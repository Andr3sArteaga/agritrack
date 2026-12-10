import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EstadoCampana } from '../../../generated/prisma/enums';
import {
  CULTIVO_REPOSITORY,
  type CultivoRepository,
} from '../../cultivos/domain/repositories/cultivo.repository';
import {
  PARCELA_REPOSITORY,
  type ParcelaRepository,
} from '../../parcelas/domain/repositories/parcela.repository';
import { EntrenamientoService } from '../../prediccion/application/entrenamiento.service';
import {
  CAMPANA_REPOSITORY,
  type CampanaRepository,
} from '../domain/repositories/campana.repository';
import {
  encontrarCampanaSolapada,
  errorRangoFechasCampana,
} from '../domain/rules/validar-fechas-campana';
import { errorTransicionEstadoCampana } from '../domain/rules/validar-transicion-estado-campana';
import { CampanaResponseDto } from './dto/campana-response.dto';
import { CreateCampanaDto } from './dto/create-campana.dto';
import { UpdateCampanaDto } from './dto/update-campana.dto';

@Injectable()
export class CampanasService {
  private readonly logger = new Logger(CampanasService.name);

  constructor(
    @Inject(CAMPANA_REPOSITORY)
    private readonly campanaRepository: CampanaRepository,
    @Inject(PARCELA_REPOSITORY)
    private readonly parcelaRepository: ParcelaRepository,
    @Inject(CULTIVO_REPOSITORY)
    private readonly cultivoRepository: CultivoRepository,
    @Optional()
    @Inject(EntrenamientoService)
    private readonly entrenamientoService?: EntrenamientoService,
  ) {}

  async findAll(parcelaId?: string): Promise<CampanaResponseDto[]> {
    const campanas = await this.campanaRepository.findAll(parcelaId);
    return campanas.map((campana) => CampanaResponseDto.fromEntity(campana));
  }

  async findById(id: string): Promise<CampanaResponseDto> {
    const campana = await this.campanaRepository.findById(id);
    if (!campana) {
      throw new NotFoundException('Campana no encontrada');
    }
    return CampanaResponseDto.fromEntity(campana);
  }

  async create(dto: CreateCampanaDto): Promise<CampanaResponseDto> {
    const parcela = await this.parcelaRepository.findById(dto.parcelaId);
    if (!parcela) {
      throw new NotFoundException('Parcela no encontrada');
    }
    if (parcela.activa === false) {
      throw new ConflictException(
        'No se puede crear una campaña en una parcela desactivada',
      );
    }
    const cultivo = await this.cultivoRepository.findById(dto.cultivoId);
    if (!cultivo) {
      throw new NotFoundException('Cultivo no encontrado');
    }

    const estado = dto.estado ?? EstadoCampana.PLANIFICADA;
    const fechaInicio = new Date(dto.fechaInicio);
    const fechaFin = dto.fechaFin ? new Date(dto.fechaFin) : null;
    await this.validarFechasYSolapamiento(
      dto.parcelaId,
      fechaInicio,
      fechaFin,
      estado,
    );
    if (estado === EstadoCampana.EN_CURSO) {
      await this.asegurarSinEnCursoActiva(dto.parcelaId);
    }

    const campana = await this.campanaRepository.create({
      parcelaId: dto.parcelaId,
      cultivoId: dto.cultivoId,
      temporada: dto.temporada,
      fechaInicio,
      fechaFin,
      estado,
    });
    return CampanaResponseDto.fromEntity(campana);
  }

  async update(
    id: string,
    dto: UpdateCampanaDto,
  ): Promise<CampanaResponseDto> {
    const actual = await this.campanaRepository.findById(id);
    if (!actual) {
      throw new NotFoundException('Campana no encontrada');
    }

    if (dto.estado !== undefined && dto.estado !== actual.estado) {
      const errorEstado = errorTransicionEstadoCampana(
        actual.estado,
        dto.estado,
      );
      if (errorEstado) {
        throw new ConflictException(errorEstado);
      }
    }
    if ((dto.fechaFin as unknown) === null) {
      throw new BadRequestException('fechaFin no puede ser nula');
    }

    const fechaInicio = dto.fechaInicio
      ? new Date(dto.fechaInicio)
      : actual.fechaInicio;
    const fechaFin =
      dto.fechaFin === undefined ? actual.fechaFin : new Date(dto.fechaFin);
    const estado = dto.estado ?? actual.estado;

    await this.validarFechasYSolapamiento(
      actual.parcelaId,
      fechaInicio,
      fechaFin,
      estado,
      id,
    );

    if (dto.estado === EstadoCampana.EN_CURSO) {
      await this.asegurarSinEnCursoActiva(actual.parcelaId, id);
    }

    const campana = await this.campanaRepository.update(id, {
      temporada: dto.temporada,
      fechaInicio: dto.fechaInicio ? new Date(dto.fechaInicio) : undefined,
      fechaFin:
        dto.fechaFin === undefined ? undefined : new Date(dto.fechaFin),
      estado: dto.estado,
    });
    if (
      dto.estado === EstadoCampana.COSECHADA &&
      actual.estado !== EstadoCampana.COSECHADA &&
      this.entrenamientoService
    ) {
      await this.entrenamientoService
        .entrenarAlCerrarCampana(actual.cultivoId)
        .catch((error: unknown) => {
          const detalle = error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `No se pudo reentrenar el modelo al cerrar la campaña ${id}: ${detalle}`,
          );
        });
    }
    return CampanaResponseDto.fromEntity(campana);
  }

  async delete(id: string): Promise<void> {
    const campana = await this.campanaRepository.findById(id);
    if (!campana) {
      throw new NotFoundException('Campana no encontrada');
    }
    if (campana.estado !== EstadoCampana.PLANIFICADA) {
      throw new ConflictException(
        'Solo se pueden eliminar campañas en estado PLANIFICADA',
      );
    }
    const deps = await this.campanaRepository.contarDependencias(id);
    if (deps.actividades > 0) {
      throw new ConflictException(
        'No se puede eliminar la campaña porque tiene actividades registradas',
      );
    }
    if (deps.gastos > 0) {
      throw new ConflictException(
        'No se puede eliminar la campaña porque tiene gastos registrados',
      );
    }
    if (deps.presupuestos > 0) {
      throw new ConflictException(
        'No se puede eliminar la campaña porque tiene un presupuesto registrado',
      );
    }
    if (deps.registrosCosecha > 0) {
      throw new ConflictException(
        'No se puede eliminar la campaña porque tiene un registro de cosecha asociado',
      );
    }
    await this.campanaRepository.delete(id);
  }

  private async validarFechasYSolapamiento(
    parcelaId: string,
    fechaInicio: Date,
    fechaFin: Date | null,
    estado: EstadoCampana,
    excludeId?: string,
  ): Promise<void> {
    const errorRango = errorRangoFechasCampana(fechaInicio, fechaFin);
    if (errorRango) {
      throw new BadRequestException(errorRango);
    }

    const campanasParcela = await this.campanaRepository.findAll(parcelaId);
    const solapada = encontrarCampanaSolapada(
      { fechaInicio, fechaFin, estado },
      campanasParcela,
      excludeId,
    );
    if (solapada) {
      throw new ConflictException(
        `Las fechas se solapan con la campaña "${solapada.temporada}" en esta parcela`,
      );
    }
  }

  private async asegurarSinEnCursoActiva(
    parcelaId: string,
    excludeId?: string,
  ): Promise<void> {
    const enCurso = await this.campanaRepository.findEnCursoByParcela(
      parcelaId,
      excludeId,
    );
    if (enCurso) {
      throw new ConflictException(
        'La parcela ya tiene una campana EN_CURSO. Finalizala antes de iniciar otra.',
      );
    }
  }
}
