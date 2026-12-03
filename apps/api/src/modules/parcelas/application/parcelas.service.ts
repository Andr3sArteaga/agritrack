import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as turf from '@turf/turf';
import type { Feature, Polygon } from 'geojson';
import { ParcelaEntity, PoligonoGeoJson } from '../domain/entities/parcela.entity';
import {
  PARCELA_REPOSITORY,
  type ParcelaRepository,
} from '../domain/repositories/parcela.repository';
import { validarNuevaFotoParcela } from '../domain/rules/validar-foto-parcela';
import { existeNombreParcelaDuplicado } from '../domain/rules/validar-parcela';
import { CreateFotoParcelaDto, FotoParcelaResponseDto, UpdateFotoParcelaDto } from './dto/foto-parcela.dto';
import { CreateParcelaDto } from './dto/create-parcela.dto';
import { ParcelaResponseDto } from './dto/parcela-response.dto';
import { PoligonoDto } from './dto/poligono.dto';
import { UpdateParcelaDto } from './dto/update-parcela.dto';

const AREA_SUPERPOSICION_MINIMA_M2 = 1;

@Injectable()
export class ParcelasService {
  constructor(
    @Inject(PARCELA_REPOSITORY)
    private readonly parcelaRepository: ParcelaRepository,
  ) {}

  async findAll(): Promise<ParcelaResponseDto[]> {
    const parcelas = await this.parcelaRepository.findAll();
    return parcelas.map((parcela) => ParcelaResponseDto.fromEntity(parcela));
  }

  async findById(id: string): Promise<ParcelaResponseDto> {
    const parcela = await this.parcelaRepository.findById(id);
    if (!parcela) {
      throw new NotFoundException('Parcela no encontrada');
    }
    return ParcelaResponseDto.fromEntity(parcela);
  }

  async create(dto: CreateParcelaDto): Promise<ParcelaResponseDto> {
    const nombre = dto.nombre.trim();
    const existentes = await this.parcelaRepository.findAll();
    if (existeNombreParcelaDuplicado(nombre, existentes)) {
      throw new ConflictException('Ya existe una parcela activa con ese nombre');
    }

    let hectareas = dto.hectareas;
    let advertencia: string | undefined;

    if (dto.poligono) {
      const feature = this.construirYValidarPoligono(dto.poligono);
      hectareas = this.calcularHectareas(feature);
      if (hectareas <= 0) {
        throw new BadRequestException(
          'El área del polígono debe ser mayor a 0 hectáreas',
        );
      }
      advertencia = await this.detectarSuperposicion(
        feature,
        undefined,
        existentes,
      );
    }

    const parcela = await this.parcelaRepository.create({
      ...dto,
      nombre,
      hectareas,
      poligono: (dto.poligono as PoligonoGeoJson | undefined) ?? null,
    });

    const respuesta = ParcelaResponseDto.fromEntity(parcela);
    respuesta.advertencia = advertencia;
    return respuesta;
  }

  async update(id: string, dto: UpdateParcelaDto): Promise<ParcelaResponseDto> {
    const actual = await this.findById(id);

    const seraActiva = dto.activa ?? actual.activa;
    const seraPreventa =
      dto.disponibleParaPreventa ?? actual.disponibleParaPreventa;
    const nombreFinal =
      dto.nombre !== undefined ? dto.nombre.trim() : actual.nombre;

    if (dto.activa === false) {
      if (await this.parcelaRepository.tieneCampanaEnCurso(id)) {
        throw new ConflictException(
          'No se puede desactivar una parcela que tiene una campaña en curso',
        );
      }
    }

    if (!seraActiva && seraPreventa) {
      throw new BadRequestException(
        'No se puede habilitar para preventa una parcela inactiva',
      );
    }

    const necesitaRevisarNombre =
      seraActiva && (dto.nombre !== undefined || !actual.activa);
    let existentes: ParcelaEntity[] | undefined;
    if (necesitaRevisarNombre) {
      existentes = await this.parcelaRepository.findAll();
      if (existeNombreParcelaDuplicado(nombreFinal, existentes, id)) {
        throw new ConflictException(
          'Ya existe una parcela activa con ese nombre',
        );
      }
    }

    let hectareas = dto.hectareas;
    let advertencia: string | undefined;

    if (dto.poligono) {
      const feature = this.construirYValidarPoligono(dto.poligono);
      hectareas = this.calcularHectareas(feature);
      if (hectareas <= 0) {
        throw new BadRequestException(
          'El área del polígono debe ser mayor a 0 hectáreas',
        );
      }
      advertencia = await this.detectarSuperposicion(feature, id, existentes);
    }

    const parcela = await this.parcelaRepository.update(id, {
      ...dto,
      ...(dto.nombre !== undefined ? { nombre: nombreFinal } : {}),
      hectareas,
      poligono: dto.poligono as PoligonoGeoJson | null | undefined,
    });

    const respuesta = ParcelaResponseDto.fromEntity(parcela);
    respuesta.advertencia = advertencia;
    return respuesta;
  }

  async desactivar(id: string): Promise<ParcelaResponseDto> {
    await this.findById(id);
    if (await this.parcelaRepository.tieneCampanaEnCurso(id)) {
      throw new ConflictException(
        'No se puede desactivar una parcela que tiene una campaña en curso',
      );
    }
    const parcela = await this.parcelaRepository.update(id, {
      activa: false,
      disponibleParaPreventa: false,
    });
    return ParcelaResponseDto.fromEntity(parcela);
  }

  async listarFotos(parcelaId: string): Promise<FotoParcelaResponseDto[]> {
    await this.findById(parcelaId);
    const fotos = await this.parcelaRepository.listarFotos(parcelaId);
    return fotos.map((foto) => FotoParcelaResponseDto.fromItem(foto));
  }

  async agregarFoto(
    parcelaId: string,
    dto: CreateFotoParcelaDto,
    usuarioId: string,
  ): Promise<FotoParcelaResponseDto> {
    await this.findById(parcelaId);
    const existentes = await this.parcelaRepository.listarFotos(parcelaId);
    const validacion = validarNuevaFotoParcela(dto.imagenData, existentes.length);
    if (!validacion.valido) {
      throw new BadRequestException(validacion.motivo);
    }

    const foto = await this.parcelaRepository.crearFoto({
      parcelaId,
      imagenData: dto.imagenData.trim(),
      descripcion: dto.descripcion?.trim() || null,
      visibleEnPreventa: dto.visibleEnPreventa ?? true,
      subidaPorId: usuarioId,
    });
    return FotoParcelaResponseDto.fromItem(foto);
  }

  async actualizarFoto(
    parcelaId: string,
    fotoId: string,
    dto: UpdateFotoParcelaDto,
  ): Promise<FotoParcelaResponseDto> {
    const foto = await this.parcelaRepository.buscarFotoPorId(fotoId);
    if (!foto || foto.parcelaId !== parcelaId) {
      throw new NotFoundException('Foto no encontrada en esta parcela');
    }

    const actualizada = await this.parcelaRepository.actualizarFoto(fotoId, {
      ...(dto.descripcion !== undefined
        ? { descripcion: dto.descripcion?.trim() || null }
        : {}),
      ...(dto.visibleEnPreventa !== undefined
        ? { visibleEnPreventa: dto.visibleEnPreventa }
        : {}),
    });
    return FotoParcelaResponseDto.fromItem(actualizada);
  }

  async eliminarFoto(parcelaId: string, fotoId: string): Promise<void> {
    const foto = await this.parcelaRepository.buscarFotoPorId(fotoId);
    if (!foto || foto.parcelaId !== parcelaId) {
      throw new NotFoundException('Foto no encontrada en esta parcela');
    }
    await this.parcelaRepository.eliminarFoto(fotoId);
  }

  private construirYValidarPoligono(
    poligono: PoligonoDto,
  ): Feature<Polygon> {
    if (poligono.type !== 'Polygon') {
      throw new BadRequestException('El poligono debe ser de tipo Polygon');
    }
    if (!Array.isArray(poligono.coordinates) || poligono.coordinates.length !== 1) {
      throw new BadRequestException(
        'El poligono debe tener un solo anillo, sin huecos',
      );
    }

    const anillo = poligono.coordinates[0];
    if (!Array.isArray(anillo) || anillo.length < 4) {
      throw new BadRequestException(
        'El poligono debe tener al menos 3 vertices',
      );
    }

    const primero = anillo[0];
    const ultimo = anillo[anillo.length - 1];
    if (primero[0] !== ultimo[0] || primero[1] !== ultimo[1]) {
      throw new BadRequestException(
        'El poligono debe estar cerrado (el primer y el ultimo vertice deben coincidir)',
      );
    }

    let feature: Feature<Polygon>;
    try {
      feature = turf.polygon(poligono.coordinates);
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'poligono invalido';
      throw new BadRequestException(`Poligono invalido: ${mensaje}`);
    }

    if (turf.kinks(feature).features.length > 0) {
      throw new BadRequestException('El poligono no puede autointersectarse');
    }

    return feature;
  }

  private calcularHectareas(feature: Feature<Polygon>): number {
    const areaM2 = turf.area(feature);
    return Math.round((areaM2 / 10000) * 100) / 100;
  }

  private async detectarSuperposicion(
    feature: Feature<Polygon>,
    excludeId?: string,
    parcelasPrecargadas?: ParcelaEntity[],
  ): Promise<string | undefined> {
    const parcelas =
      parcelasPrecargadas ?? (await this.parcelaRepository.findAll());

    for (const otra of parcelas) {
      if (!otra.activa || !otra.poligono || otra.id === excludeId) continue;

      let otraFeature: Feature<Polygon>;
      try {
        otraFeature = turf.polygon(otra.poligono.coordinates);
      } catch {
        continue;
      }

      const interseccion = turf.intersect(
        turf.featureCollection([feature, otraFeature]),
      );
      if (interseccion && turf.area(interseccion) > AREA_SUPERPOSICION_MINIMA_M2) {
        return `El poligono se superpone con la parcela "${otra.nombre}"`;
      }
    }

    return undefined;
  }
}
