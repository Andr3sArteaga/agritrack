import { EstadoCampana } from '../../../../generated/prisma/enums';
import {
  campanaSolapaConOtra,
  encontrarCampanaSolapada,
  errorRangoFechasCampana,
} from './validar-fechas-campana';

const d = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

describe('validar-fechas-campana', () => {
  it('rechaza fechaFin anterior a fechaInicio', () => {
    expect(errorRangoFechasCampana(d('2026-11-01'), d('2026-10-31'))).toBe(
      'La fecha de fin no puede ser anterior a la fecha de inicio.',
    );
  });

  it('acepta fechaFin igual o posterior a fechaInicio, o sin fechaFin', () => {
    expect(errorRangoFechasCampana(d('2026-11-01'), d('2026-11-01'))).toBeNull();
    expect(errorRangoFechasCampana(d('2026-11-01'), d('2027-03-15'))).toBeNull();
    expect(errorRangoFechasCampana(d('2026-11-01'), null)).toBeNull();
  });

  it('detecta solapamiento con y sin fechaFin abierta', () => {
    expect(
      campanaSolapaConOtra(
        { fechaInicio: d('2026-08-01'), fechaFin: d('2026-12-01') },
        { fechaInicio: d('2026-11-01'), fechaFin: d('2027-03-15') },
      ),
    ).toBe(true);
    expect(
      campanaSolapaConOtra(
        { fechaInicio: d('2026-08-01'), fechaFin: null },
        { fechaInicio: d('2027-01-01'), fechaFin: d('2027-04-01') },
      ),
    ).toBe(true);
    expect(
      campanaSolapaConOtra(
        { fechaInicio: d('2026-05-01'), fechaFin: d('2026-09-15') },
        { fechaInicio: d('2026-09-16'), fechaFin: d('2027-01-15') },
      ),
    ).toBe(false);
  });

  it('ignora campañas COSECHADA y a sí misma al buscar solapamientos', () => {
    const existentes = [
      {
        id: 'c-cosechada',
        temporada: 'Verano 2025',
        fechaInicio: d('2026-08-01'),
        fechaFin: d('2026-12-01'),
        estado: EstadoCampana.COSECHADA,
      },
      {
        id: 'c-activa',
        temporada: 'Verano 2026',
        fechaInicio: d('2026-11-01'),
        fechaFin: d('2027-03-15'),
        estado: EstadoCampana.EN_CURSO,
      },
    ];

    expect(
      encontrarCampanaSolapada(
        {
          fechaInicio: d('2026-09-01'),
          fechaFin: d('2026-10-15'),
          estado: EstadoCampana.PLANIFICADA,
        },
        existentes,
      ),
    ).toBeNull();

    expect(
      encontrarCampanaSolapada(
        {
          fechaInicio: d('2026-11-10'),
          fechaFin: d('2027-02-01'),
          estado: EstadoCampana.PLANIFICADA,
        },
        existentes,
      )?.id,
    ).toBe('c-activa');

    expect(
      encontrarCampanaSolapada(
        {
          fechaInicio: d('2026-11-10'),
          fechaFin: d('2027-02-01'),
          estado: EstadoCampana.EN_CURSO,
        },
        existentes,
        'c-activa',
      ),
    ).toBeNull();
  });
});
