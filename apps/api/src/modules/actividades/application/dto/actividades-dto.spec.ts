jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { TipoActividad } from '../../../../generated/prisma/enums';
import { CreateActividadDto } from './create-actividad.dto';
import { ListarActividadesQueryDto } from './listar-actividades-query.dto';

async function validar<T extends object>(
  clase: new () => T,
  entrada: Record<string, unknown>,
) {
  return validate(plainToInstance(clase, entrada));
}

describe('Actividades DTOs (AUD-015)', () => {
  describe('ListarActividadesQueryDto', () => {
    it('acepta campanaId no vacio y recorta espacios', async () => {
      const instancia = plainToInstance(ListarActividadesQueryDto, {
        campanaId: '  camp_1  ',
      });
      expect(await validate(instancia)).toHaveLength(0);
      expect(instancia.campanaId).toBe('camp_1');
    });

    it.each([
      ['sin campanaId', {}],
      ['campanaId vacio', { campanaId: '' }],
      ['campanaId solo espacios', { campanaId: '   ' }],
    ])('rechaza con 400: %s', async (_caso, entrada) => {
      expect(
        (await validar(ListarActividadesQueryDto, entrada)).length,
      ).toBeGreaterThan(0);
    });
  });

  describe('CreateActividadDto', () => {
    const baseSiembra = {
      campanaId: 'camp_1',
      tipo: TipoActividad.SIEMBRA,
      fecha: '2026-11-05',
      descripcion: 'Siembra directa',
    };

    it('acepta actividad normal, COSECHA y correccion validas', async () => {
      expect(await validar(CreateActividadDto, baseSiembra)).toHaveLength(0);
      expect(
        await validar(CreateActividadDto, {
          ...baseSiembra,
          tipo: TipoActividad.COSECHA,
          rendimientoTnHa: 3.4,
        }),
      ).toHaveLength(0);
      expect(
        await validar(CreateActividadDto, {
          ...baseSiembra,
          correccionDeId: 'act_1',
          motivoCorreccion: 'Ajuste de fecha',
        }),
      ).toHaveLength(0);
    });

    it.each([
      ['correccionDeId vacio', { ...baseSiembra, correccionDeId: '' }],
      ['correccionDeId solo espacios', { ...baseSiembra, correccionDeId: '   ' }],
      ['correccionDeId null', { ...baseSiembra, correccionDeId: null }],
      [
        'rendimientoTnHa string en SIEMBRA',
        { ...baseSiembra, rendimientoTnHa: 'abc' },
      ],
      [
        'rendimientoTnHa negativo en SIEMBRA',
        { ...baseSiembra, rendimientoTnHa: -5 },
      ],
      [
        'motivoCorreccion numerico sin correccionDeId',
        { ...baseSiembra, motivoCorreccion: 123 },
      ],
      [
        'motivoCorreccion solo espacios en correccion',
        { ...baseSiembra, correccionDeId: 'act_1', motivoCorreccion: '   ' },
      ],
      ['descripcion vacia', { ...baseSiembra, descripcion: '' }],
      ['descripcion solo espacios', { ...baseSiembra, descripcion: '   ' }],
      ['descripcion > 500', { ...baseSiembra, descripcion: 'a'.repeat(501) }],
      ['insumo > 150', { ...baseSiembra, insumo: 'a'.repeat(151) }],
      ['unidad > 100', { ...baseSiembra, unidad: 'a'.repeat(101) }],
      [
        'maquinariaUtilizada > 150',
        { ...baseSiembra, maquinariaUtilizada: 'a'.repeat(151) },
      ],
      [
        'motivoCorreccion > 500',
        {
          ...baseSiembra,
          correccionDeId: 'act_1',
          motivoCorreccion: 'a'.repeat(501),
        },
      ],
    ])('rechaza con 400: %s', async (_caso, entrada) => {
      expect(
        (await validar(CreateActividadDto, entrada)).length,
      ).toBeGreaterThan(0);
    });
  });
});
