jest.mock('@nestjs/swagger', () => ({
  ApiPropertyOptional: () => () => undefined,
}));

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EstadoCampana } from '../../../../generated/prisma/enums';
import { UpdateCampanaDto } from './update-campana.dto';

async function erroresDe(entrada: Record<string, unknown>) {
  return validate(plainToInstance(UpdateCampanaDto, entrada));
}

describe('UpdateCampanaDto (AUD-011)', () => {
  it('acepta payload vacío o con campos válidos', async () => {
    expect(await erroresDe({})).toHaveLength(0);
    expect(await erroresDe({ estado: EstadoCampana.EN_CURSO })).toHaveLength(0);
    expect(
      await erroresDe({
        temporada: '  Verano 2026  ',
        fechaInicio: '2026-11-01',
        fechaFin: '2027-03-01',
      }),
    ).toHaveLength(0);
  });

  it.each([
    ['fechaFin null', { fechaFin: null }],
    ['estado null', { estado: null }],
    ['temporada null', { temporada: null }],
    ['temporada solo espacios', { temporada: '   ' }],
    ['fechaInicio null', { fechaInicio: null }],
  ])('rechaza con 400: %s', async (_caso, entrada) => {
    expect((await erroresDe(entrada)).length).toBeGreaterThan(0);
  });
});
