const OFFSET_LA_PAZ_MS = 4 * 60 * 60 * 1000;

/**
 * Fecha calendario actual en Bolivia (America/La_Paz, UTC-4 fijo sin horario
 * de verano) en formato YYYY-MM-DD.
 */
export function hoyLaPaz(ahora: Date = new Date()): string {
  return new Date(ahora.getTime() - OFFSET_LA_PAZ_MS)
    .toISOString()
    .slice(0, 10);
}

/** Inicio del día calendario (00:00:00.000Z) para una fecha YYYY-MM-DD o ISO. */
export function inicioDiaUtc(fechaIso: string): Date {
  return new Date(`${fechaIso.slice(0, 10)}T00:00:00.000Z`);
}

/** Inicio del día actual en La Paz representado como 00:00:00.000Z. */
export function inicioHoyLaPazUtc(ahora: Date = new Date()): Date {
  return inicioDiaUtc(hoyLaPaz(ahora));
}

/** Inicio del día UTC siguiente al de `fecha` (límite superior exclusivo). */
export function inicioDiaSiguienteUtc(fecha: Date): Date {
  return new Date(
    Date.UTC(
      fecha.getUTCFullYear(),
      fecha.getUTCMonth(),
      fecha.getUTCDate() + 1,
    ),
  );
}
