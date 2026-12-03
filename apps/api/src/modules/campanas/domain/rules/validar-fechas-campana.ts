import { EstadoCampana } from '../../../../generated/prisma/enums';
import type { CampanaEntity } from '../entities/campana.entity';

const diaUtc = (fecha: Date): number =>
  Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate());

/** Valida que fechaFin no sea anterior a fechaInicio (comparando por día UTC). */
export function errorRangoFechasCampana(
  fechaInicio: Date,
  fechaFin: Date | null,
): string | null {
  if (fechaFin && diaUtc(fechaFin) < diaUtc(fechaInicio)) {
    return 'La fecha de fin no puede ser anterior a la fecha de inicio.';
  }
  return null;
}

/**
 * Indica si dos intervalos [fechaInicio, fechaFin] se cruzan.
 * Si falta fechaFin, se asume campaña abierta hacia adelante.
 */
export function campanaSolapaConOtra(
  a: { fechaInicio: Date; fechaFin: Date | null },
  b: { fechaInicio: Date; fechaFin: Date | null },
): boolean {
  const inicioA = diaUtc(a.fechaInicio);
  const finA = a.fechaFin ? diaUtc(a.fechaFin) : Number.POSITIVE_INFINITY;
  const inicioB = diaUtc(b.fechaInicio);
  const finB = b.fechaFin ? diaUtc(b.fechaFin) : Number.POSITIVE_INFINITY;
  return inicioA <= finB && inicioB <= finA;
}

/**
 * Busca otra campaña activa/planificada (no COSECHADA) de la misma parcela
 * cuyas fechas se solapen con la campaña candidata.
 */
export function encontrarCampanaSolapada<
  T extends Pick<
    CampanaEntity,
    'id' | 'temporada' | 'fechaInicio' | 'fechaFin' | 'estado'
  >,
>(
  candidata: { fechaInicio: Date; fechaFin: Date | null; estado: EstadoCampana },
  existentes: readonly T[],
  excludeId?: string,
): T | null {
  if (candidata.estado === EstadoCampana.COSECHADA) {
    return null;
  }

  return (
    existentes.find(
      (otra) =>
        otra.id !== excludeId &&
        otra.estado !== EstadoCampana.COSECHADA &&
        campanaSolapaConOtra(candidata, otra),
    ) ?? null
  );
}
