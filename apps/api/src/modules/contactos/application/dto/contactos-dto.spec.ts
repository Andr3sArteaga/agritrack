jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { TipoContacto } from '../../../../generated/prisma/enums';
import { CreateContactoDto } from './create-contacto.dto';
import { ListarContactosQueryDto } from './listar-contactos-query.dto';
import { UpdateContactoDto } from './update-contacto.dto';

async function validar<T extends object>(
  clase: new () => T,
  entrada: Record<string, unknown>,
) {
  return validate(plainToInstance(clase, entrada));
}

describe('Contactos DTOs (AUD-025)', () => {
  describe('ListarContactosQueryDto', () => {
    it('acepta tipo valido o sin tipo y convierte search vacio en undefined', async () => {
      const sinTipo = plainToInstance(ListarContactosQueryDto, {
        search: '   ',
      });
      expect(await validate(sinTipo)).toHaveLength(0);
      expect(sinTipo.search).toBeUndefined();

      expect(
        await validar(ListarContactosQueryDto, { tipo: TipoContacto.COMPRADOR }),
      ).toHaveLength(0);
    });

    it('rechaza tipo fuera de TipoContacto con 400', async () => {
      expect(
        (await validar(ListarContactosQueryDto, { tipo: 'INVALIDO' })).length,
      ).toBeGreaterThan(0);
    });
  });

  describe('CreateContactoDto y UpdateContactoDto', () => {
    it('acepta creacion y actualizacion validas', async () => {
      expect(
        await validar(CreateContactoDto, {
          tipo: TipoContacto.COMPRADOR,
          nombre: '  Juan Perez  ',
        }),
      ).toHaveLength(0);
      expect(
        await validar(UpdateContactoDto, { empresa: 'Agro SA' }),
      ).toHaveLength(0);
    });

    it.each([
      ['Create nombre vacio', CreateContactoDto, { tipo: TipoContacto.OTRO, nombre: '' }],
      [
        'Create nombre solo espacios',
        CreateContactoDto,
        { tipo: TipoContacto.OTRO, nombre: '   ' },
      ],
      [
        'Create nombre > 120',
        CreateContactoDto,
        { tipo: TipoContacto.OTRO, nombre: 'A'.repeat(121) },
      ],
      ['Update nombre vacio', UpdateContactoDto, { nombre: '' }],
      ['Update nombre solo espacios', UpdateContactoDto, { nombre: '   ' }],
      ['Update nombre null', UpdateContactoDto, { nombre: null }],
    ])('rechaza con 400: %s', async (_caso, clase, entrada) => {
      expect((await validar(clase, entrada)).length).toBeGreaterThan(0);
    });
  });
});
