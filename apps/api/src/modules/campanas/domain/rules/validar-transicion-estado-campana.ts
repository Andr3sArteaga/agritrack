import { EstadoCampana } from '../../../../generated/prisma/enums';

const TRANSICIONES_VALIDAS: Readonly<
  Record<EstadoCampana, readonly EstadoCampana[]>
> = {
  [EstadoCampana.PLANIFICADA]: [EstadoCampana.EN_CURSO],
  [EstadoCampana.EN_CURSO]: [EstadoCampana.COSECHADA],
  [EstadoCampana.COSECHADA]: [],
};

/**
 * Valida la matriz de transiciones manuales de estado de campaña.
 * Devuelve null si la transición es válida o si el estado no cambia.
 */
export function errorTransicionEstadoCampana(
  actual: EstadoCampana,
  nuevo: EstadoCampana,
): string | null {
  if (actual === nuevo) return null;
  if (TRANSICIONES_VALIDAS[actual].includes(nuevo)) return null;
  return `No se puede pasar una campaña de ${actual} a ${nuevo}.`;
}
