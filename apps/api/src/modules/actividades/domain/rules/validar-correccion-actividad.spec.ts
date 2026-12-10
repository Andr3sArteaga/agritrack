import { TipoActividad } from '../../../../generated/prisma/enums';
import { errorCorreccionActividad } from './validar-correccion-actividad';

describe('validar-correccion-actividad (AUD-001 / D5)', () => {
  it('permite corrección de la misma campaña y el mismo tipo', () => {
    expect(
      errorCorreccionActividad(
        { campanaId: 'camp_1', tipo: TipoActividad.COSECHA },
        { campanaId: 'camp_1', tipo: TipoActividad.COSECHA },
      ),
    ).toBeNull();
  });

  it('rechaza corrección que apunta a otra campaña', () => {
    expect(
      errorCorreccionActividad(
        { campanaId: 'camp_1', tipo: TipoActividad.SIEMBRA },
        { campanaId: 'camp_2', tipo: TipoActividad.SIEMBRA },
      ),
    ).toContain('misma campaña');
  });

  it('rechaza corrección que cambia el tipo de actividad', () => {
    expect(
      errorCorreccionActividad(
        { campanaId: 'camp_1', tipo: TipoActividad.SIEMBRA },
        { campanaId: 'camp_1', tipo: TipoActividad.COSECHA },
      ),
    ).toContain('mismo tipo');
  });
});
