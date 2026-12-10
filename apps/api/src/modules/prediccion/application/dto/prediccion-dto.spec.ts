import 'reflect-metadata';

jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    Inject: () => () => undefined,
    Optional: () => () => undefined,
    BadRequestException: class extends HttpError {},
    NotFoundException: class extends HttpError {},
  };
});

import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EstimacionService } from '../estimacion.service';
import { PredecirQueryDto } from './consultas-prediccion.dto';
import { ImpactoQueryDto } from './impacto-prediccion.dto';
import { GuardarRegistroCosechaDto } from './registro-cosecha.dto';

async function validar<T extends object>(
  clase: new () => T,
  entrada: Record<string, unknown>,
) {
  return validate(plainToInstance(clase, entrada));
}

describe('Prediccion y RegistroCosecha DTOs (AUD-019 / AUD-024)', () => {
  describe('GuardarRegistroCosechaDto', () => {
    it('acepta fechas AAAA-MM-DD validas y fechaSiembra null', async () => {
      expect(
        await validar(GuardarRegistroCosechaDto, {
          haSembradas: 20,
          fechaSiembra: '2026-11-10',
          fechaCosecha: '2027-03-10',
        }),
      ).toHaveLength(0);
      expect(
        await validar(GuardarRegistroCosechaDto, {
          haSembradas: 20,
          fechaSiembra: null,
        }),
      ).toHaveLength(0);
    });

    it.each([
      ['fechaSiembra corta "2026"', { fechaSiembra: '2026' }],
      ['fechaSiembra inexistente', { fechaSiembra: '2026-02-30' }],
      ['fechaCosecha corta "2026"', { fechaCosecha: '2026' }],
      ['fechaCosecha con hora', { fechaCosecha: '2026-06-01T10:00:00Z' }],
    ])('rechaza con 400: %s', async (_caso, entrada) => {
      expect(
        (await validar(GuardarRegistroCosechaDto, entrada)).length,
      ).toBeGreaterThan(0);
    });
  });

  describe('ImpactoQueryDto', () => {
    const base = { lote: 'parc_1', campana: 'camp_1' };

    it('acepta fechaSiembra valida, omitida o "" (simulador limpio)', async () => {
      expect(await validar(ImpactoQueryDto, base)).toHaveLength(0);
      expect(
        await validar(ImpactoQueryDto, { ...base, fechaSiembra: '2026-11-10' }),
      ).toHaveLength(0);
      expect(
        await validar(ImpactoQueryDto, { ...base, fechaSiembra: '' }),
      ).toHaveLength(0);
    });

    it.each([
      ['fechaSiembra corta "2026"', { ...base, fechaSiembra: '2026' }],
      ['fechaSiembra inexistente', { ...base, fechaSiembra: '2026-02-30' }],
      ['fechaSiembra con hora', { ...base, fechaSiembra: '2026-11-10T00:00Z' }],
    ])('rechaza con 400: %s', async (_caso, entrada) => {
      expect(
        (await validar(ImpactoQueryDto, entrada)).length,
      ).toBeGreaterThan(0);
    });
  });

  describe('PredecirQueryDto (GET /prediccion)', () => {
    it('acepta parcelaId y cultivoId presentes', async () => {
      expect(
        await validar(PredecirQueryDto, {
          parcelaId: 'parc_1',
          cultivoId: 'cult_1',
        }),
      ).toHaveLength(0);
    });

    it.each([
      ['sin cultivoId', { parcelaId: 'parc_1' }],
      ['sin parcelaId', { cultivoId: 'cult_1' }],
      ['cultivoId vacio', { parcelaId: 'parc_1', cultivoId: '' }],
      ['parcelaId solo espacios', { parcelaId: '   ', cultivoId: 'cult_1' }],
    ])('rechaza con 400: %s', async (_caso, entrada) => {
      expect(
        (await validar(PredecirQueryDto, entrada)).length,
      ).toBeGreaterThan(0);
    });
  });

  describe('Defensa aDia en EstimacionService', () => {
    it('lanza BadRequestException si llega fecha invalida saltando DTO', async () => {
      const datos = {
        existeCampana: jest.fn().mockResolvedValue(true),
        obtenerRegistroCosecha: jest.fn().mockResolvedValue(null),
        contextoEstimacion: jest.fn().mockResolvedValue({
          parcelaId: 'p1',
          campanaId: 'c1',
          cultivoId: 'cu1',
          origen: 'real',
          siembra: null,
          inicioCampana: new Date('2026-10-01T00:00:00.000Z'),
          hectareasParcela: 10,
        }),
      };
      const servicio = new EstimacionService(
        { estimar: jest.fn().mockResolvedValue(null) } as never,
        { estimar: jest.fn().mockResolvedValue(null) } as never,
        datos as never,
        { vigente: jest.fn().mockResolvedValue(null) } as never,
      );

      await expect(
        servicio.guardarRegistroCosecha('c1', {
          haSembradas: 10,
          fechaSiembra: '2026',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        servicio.analizarImpacto({
          lote: 'p1',
          campana: 'c1',
          fechaSiembra: '2026',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
