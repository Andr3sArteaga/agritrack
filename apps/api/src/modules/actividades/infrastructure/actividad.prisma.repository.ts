import { ConflictException, Injectable } from '@nestjs/common';
import type { Actividad as ActividadModel } from '../../../generated/prisma/client';
import { TipoActividad } from '../../../generated/prisma/enums';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import {
  calcularHashSha256,
  canonicalizarActividad,
  LOCK_KEY_CADENA_ACTIVIDADES,
} from '../../../shared/integridad/canonicalizar-actividad';
import { ActividadEntity } from '../domain/entities/actividad.entity';
import {
  ActividadRepository,
  CrearActividadData,
} from '../domain/repositories/actividad.repository';

type ActividadConCorrecciones = ActividadModel & {
  correcciones: { id: string }[];
};

@Injectable()
export class ActividadPrismaRepository implements ActividadRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(campanaId?: string): Promise<ActividadEntity[]> {
    const actividades = await this.prisma.actividad.findMany({
      where: campanaId ? { campanaId } : undefined,
      include: { correcciones: { select: { id: true } } },
      orderBy: { secuencia: 'asc' },
    });
    return actividades.map((actividad) => this.toEntity(actividad));
  }

  async findById(id: string): Promise<ActividadEntity | null> {
    const actividad = await this.prisma.actividad.findUnique({
      where: { id },
      include: { correcciones: { select: { id: true } } },
    });
    return actividad ? this.toEntity(actividad) : null;
  }

  async findTodasOrdenadas(): Promise<ActividadEntity[]> {
    const actividades = await this.prisma.actividad.findMany({
      include: { correcciones: { select: { id: true } } },
      orderBy: { secuencia: 'asc' },
    });
    return actividades.map((actividad) => this.toEntity(actividad));
  }

  async findPorParcela(parcelaId: string): Promise<ActividadEntity[]> {
    const actividades = await this.prisma.actividad.findMany({
      where: { campana: { parcelaId } },
      include: { correcciones: { select: { id: true } } },
      orderBy: { secuencia: 'asc' },
    });
    return actividades.map((actividad) => this.toEntity(actividad));
  }

  async existeCosechaVigente(campanaId: string): Promise<boolean> {
    const total = await this.prisma.actividad.count({
      where: {
        campanaId,
        tipo: TipoActividad.COSECHA,
        correcciones: { none: {} },
      },
    });
    return total > 0;
  }

  async crearConIntegridad(
    data: CrearActividadData,
  ): Promise<ActividadEntity> {
    const creada = await this.prisma.$transaction(async (tx) => {
      // Serializa las inserciones para que dos actividades concurrentes
      // nunca calculen el hash a partir del mismo hashAnterior.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY_CADENA_ACTIVIDADES})`;

      // Verifica bifurcación bajo el lock para evitar carreras antes del índice único.
      if (data.correccionDeId) {
        const yaCorregida = await tx.actividad.findFirst({
          where: { correccionDeId: data.correccionDeId },
          select: { id: true },
        });
        if (yaCorregida) {
          throw new ConflictException(
            'Esa actividad ya fue corregida; corrige la versión vigente.',
          );
        }
      }

      // La secuencia se calcula como MAX(secuencia)+1 bajo el lock (no con
      // nextval): una secuencia de Postgres no se revierte con el rollback y
      // una transaccion fallida dejaria un hueco falso en la cadena.
      const ultima = await tx.actividad.findFirst({
        orderBy: { secuencia: 'desc' },
        select: { hash: true, secuencia: true },
      });
      const secuencia = (ultima?.secuencia ?? 0) + 1;
      const hashAnterior = ultima?.hash ?? null;

      const contenidoCanonico = canonicalizarActividad({
        secuencia,
        campanaId: data.campanaId,
        tipo: data.tipo,
        fecha: data.fecha,
        descripcion: data.descripcion,
        insumo: data.insumo,
        cantidad: data.cantidad,
        unidad: data.unidad,
        responsableId: data.responsableId,
        tercerizado: data.tercerizado,
        maquinariaUtilizada: data.maquinariaUtilizada,
        rendimientoTnHa: data.rendimientoTnHa,
        correccionDeId: data.correccionDeId,
        motivoCorreccion: data.motivoCorreccion,
        hashAnterior,
      });
      const hash = calcularHashSha256(contenidoCanonico);

      return tx.actividad.create({
        data: { ...data, secuencia, hash, hashAnterior },
        include: { correcciones: { select: { id: true } } },
      });
    });

    return this.toEntity(creada);
  }

  private toEntity(actividad: ActividadConCorrecciones): ActividadEntity {
    return new ActividadEntity(
      actividad.id,
      actividad.secuencia,
      actividad.campanaId,
      actividad.tipo,
      actividad.fecha,
      actividad.descripcion,
      actividad.insumo,
      actividad.cantidad,
      actividad.unidad,
      actividad.responsableId,
      actividad.tercerizado,
      actividad.maquinariaUtilizada,
      actividad.rendimientoTnHa,
      actividad.correccionDeId,
      actividad.motivoCorreccion,
      actividad.hash,
      actividad.hashAnterior,
      actividad.createdAt,
      actividad.correcciones.length === 0,
    );
  }
}
