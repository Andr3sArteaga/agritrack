import type { ParcelaEntity } from '../entities/parcela.entity';

/** Normaliza espacios internos y mayúsculas para comparar nombres de parcelas. */
export function normalizarNombreParcela(nombre: string): string {
  return nombre.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Devuelve true si ya existe otra parcela activa con el mismo nombre
 * (ignorando mayúsculas y espacios extra).
 */
export function existeNombreParcelaDuplicado(
  nombre: string,
  parcelas: readonly Pick<ParcelaEntity, 'id' | 'nombre' | 'activa'>[],
  excludeId?: string,
): boolean {
  const objetivo = normalizarNombreParcela(nombre);
  if (!objetivo) return false;
  return parcelas.some(
    (parcela) =>
      parcela.activa &&
      parcela.id !== excludeId &&
      normalizarNombreParcela(parcela.nombre) === objetivo,
  );
}
