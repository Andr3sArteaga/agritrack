import {
  hoyLaPaz,
  inicioDiaSiguienteUtc,
  inicioDiaUtc,
  inicioHoyLaPazUtc,
} from './fechas';

describe('fechas (America/La_Paz)', () => {
  it('devuelve el día calendario correcto en horario diurno', () => {
    const ahora = new Date('2026-12-09T15:00:00.000Z'); // 11:00 La Paz
    expect(hoyLaPaz(ahora)).toBe('2026-12-09');
    expect(inicioHoyLaPazUtc(ahora)).toEqual(
      new Date('2026-12-09T00:00:00.000Z'),
    );
  });

  it('mantiene el día local en la franja 20:00-23:59 Bolivia aunque UTC ya sea el día siguiente', () => {
    const diezNoche = new Date('2026-12-10T02:00:00.000Z'); // 22:00 del 9 dic
    const finDia = new Date('2026-12-10T03:59:59.000Z'); // 23:59:59 del 9 dic
    const medianoche = new Date('2026-12-10T04:00:00.000Z'); // 00:00 del 10 dic

    expect(hoyLaPaz(diezNoche)).toBe('2026-12-09');
    expect(hoyLaPaz(finDia)).toBe('2026-12-09');
    expect(hoyLaPaz(medianoche)).toBe('2026-12-10');
    expect(inicioHoyLaPazUtc(diezNoche)).toEqual(
      new Date('2026-12-09T00:00:00.000Z'),
    );
  });

  it('calcula inicioDiaUtc e inicioDiaSiguienteUtc incluyendo cambio de año', () => {
    const finAnio = inicioDiaUtc('2026-12-31T18:45:00.000Z');
    expect(finAnio).toEqual(new Date('2026-12-31T00:00:00.000Z'));
    expect(inicioDiaSiguienteUtc(finAnio)).toEqual(
      new Date('2027-01-01T00:00:00.000Z'),
    );
  });
});
