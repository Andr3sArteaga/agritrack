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

export const MAX_VERTICES_POLIGONO = 1000;

/**
 * Valida la estructura, rango geográfico, límite de vértices y cierre del anillo
 * exterior de un polígono GeoJSON ([lng, lat]). Devuelve null si es válido.
 */
export function validarCoordenadasPoligono(anillo: unknown): string | null {
  if (!Array.isArray(anillo) || anillo.length < 4) {
    return 'El poligono debe tener al menos 3 vertices';
  }
  if (anillo.length - 1 > MAX_VERTICES_POLIGONO) {
    return `El poligono supera el maximo permitido de ${MAX_VERTICES_POLIGONO} vertices`;
  }

  for (const punto of anillo) {
    if (!Array.isArray(punto) || punto.length < 2) {
      return 'Cada vertice del poligono debe ser un par [lng, lat]';
    }
    const lng: unknown = punto[0];
    const lat: unknown = punto[1];
    if (
      typeof lng !== 'number' ||
      !Number.isFinite(lng) ||
      typeof lat !== 'number' ||
      !Number.isFinite(lat)
    ) {
      return 'Las coordenadas del poligono deben ser numeros finitos';
    }
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      return 'Las coordenadas del poligono estan fuera de rango geografico valido';
    }
  }

  const primero = anillo[0] as [number, number];
  const ultimo = anillo[anillo.length - 1] as [number, number];
  if (primero[0] !== ultimo[0] || primero[1] !== ultimo[1]) {
    return 'El poligono debe estar cerrado (el primer y el ultimo vertice deben coincidir)';
  }

  return null;
}
