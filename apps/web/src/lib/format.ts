export function formatearFecha(fecha: string | null): string {
  if (!fecha) return "—";
  return new Date(fecha).toLocaleDateString("es-BO", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Fecha y hora en hora de Bolivia (la fecha de generacion de un reporte). */
export function formatearFechaHora(fecha: string): string {
  return new Date(fecha).toLocaleString("es-BO", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/La_Paz",
  });
}

/** "2026-06-01T00:00:00.000Z" -> "2026-06-01" (valor de un <input type="date">). */
export function aFechaInput(fecha: string): string {
  return fecha.slice(0, 10);
}

export function formatearBs(monto: number | null): string {
  if (monto === null) return "—";
  return `Bs ${monto.toLocaleString("es-BO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Para StatCard: sin monto devuelve null y la tarjeta muestra "Sin datos". */
export const formatearBsONulo = (monto: number | null): string | null =>
  monto === null ? null : formatearBs(monto);

/**
 * Convierte texto escrito por el usuario ("20", "20,50", "20.50", "20000",
 * "20.000", "20.000,00", "20,000.00", "20,000,00") a numero.
 */
export function parsearMonto(valor: string): number | null {
  const limpio = valor
    .trim()
    .replace(/^bs\.?\s*/i, "")
    .replace(/\s+/g, "");

  if (!limpio || /[^0-9.,]/.test(limpio) || /[.,]{2,}/.test(limpio) || /[.,]$/.test(limpio)) {
    return null;
  }

  const partes = limpio.split(/[.,]/);
  let numero: number;

  if (partes.length === 1) {
    numero = Number(partes[0]);
  } else if (partes.length === 2) {
    const [entero, resto] = partes;
    if (entero !== "" && !/^0+$/.test(entero) && entero.length <= 3 && resto.length === 3) {
      numero = Number(`${entero}${resto}`);
    } else {
      numero = Number(`${entero || "0"}.${resto}`);
    }
  } else {
    const primera = partes[0];
    const intermedias = partes.slice(1, -1);
    if (
      primera.length < 1 ||
      primera.length > 3 ||
      intermedias.some((grupo) => grupo.length !== 3)
    ) {
      return null;
    }

    const separadores = limpio.match(/[.,]/g) ?? [];
    const ultimoSep = separadores[separadores.length - 1];
    const penultimoSep = separadores[separadores.length - 2];
    const ultima = partes[partes.length - 1];

    if (ultima.length === 3 && ultimoSep === penultimoSep) {
      numero = Number(partes.join(""));
    } else if (
      (ultima.length >= 1 && ultima.length <= 2) ||
      (ultima.length === 3 && ultimoSep !== penultimoSep)
    ) {
      numero = Number(`${partes.slice(0, -1).join("")}.${ultima}`);
    } else {
      return null;
    }
  }

  return Number.isFinite(numero) ? numero : null;
}

/** Formatea un monto numerico en formato es-BO para campos editables (ej. 20.000,00). */
export function formatearMontoInput(monto: number): string {
  return monto.toLocaleString("es-BO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
