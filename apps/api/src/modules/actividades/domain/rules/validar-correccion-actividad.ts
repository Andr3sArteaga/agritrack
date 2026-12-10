import { TipoActividad } from '../../../../generated/prisma/enums';

/**
 * Valida que una corrección mantenga la misma campaña y el mismo tipo de labor
 * que la actividad original (D5 / AUD-001). Devuelve null si es válida.
 */
export function errorCorreccionActividad(
  original: { campanaId: string; tipo: TipoActividad },
  candidata: { campanaId: string; tipo: TipoActividad },
): string | null {
  if (
    original.campanaId !== candidata.campanaId ||
    original.tipo !== candidata.tipo
  ) {
    return 'La corrección debe ser de la misma campaña y del mismo tipo de labor';
  }
  return null;
}
