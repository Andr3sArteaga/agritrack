jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    Inject: () => () => undefined,
    BadRequestException: class extends HttpError {},
    ConflictException: class extends HttpError {},
    NotFoundException: class extends HttpError {},
  };
});
jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import { ParcelaEntity } from '../domain/entities/parcela.entity';
import type { ParcelaRepository } from '../domain/repositories/parcela.repository';
import { ParcelasService } from './parcelas.service';

function parcelaDemo(parcial: Partial<ParcelaEntity> = {}): ParcelaEntity {
  const ahora = new Date('2026-12-01T00:00:00.000Z');
  return new ParcelaEntity(
    parcial.id ?? 'p1',
    parcial.nombre ?? 'Parcela El Ceibo',
    parcial.hectareas ?? 25.45,
    parcial.ubicacionTexto ?? 'Pailón Sur',
    parcial.lat ?? null,
    parcial.lng ?? null,
    parcial.disponibleParaPreventa ?? false,
    parcial.activa ?? true,
    parcial.poligono ?? null,
    parcial.createdAt ?? ahora,
    parcial.updatedAt ?? ahora,
  );
}

describe('ParcelasService (validaciones)', () => {
  const crearServicio = (opciones: {
    parcelas?: ParcelaEntity[];
    tieneEnCurso?: boolean;
  }) => {
    const lista = opciones.parcelas ?? [parcelaDemo()];
    const repo = {
      findAll: jest.fn().mockResolvedValue(lista),
      findById: jest
        .fn()
        .mockImplementation(async (id: string) =>
          lista.find((p) => p.id === id) ?? null,
        ),
      tieneCampanaEnCurso: jest
        .fn()
        .mockResolvedValue(opciones.tieneEnCurso ?? false),
      create: jest
        .fn()
        .mockImplementation(async (data) =>
          parcelaDemo({ id: 'p-nueva', ...data }),
        ),
      update: jest
        .fn()
        .mockImplementation(async (id, data) =>
          parcelaDemo({ ...lista.find((p) => p.id === id), ...data }),
        ),
    } as unknown as ParcelaRepository;

    return { servicio: new ParcelasService(repo), repo };
  };

  it('rechaza crear parcela con nombre duplicado en otra parcela activa', async () => {
    const { servicio, repo } = crearServicio({});
    await expect(
      servicio.create({
        nombre: '  parcela   EL ceibo ',
        hectareas: 15,
        ubicacionTexto: 'Pailón Sur',
      }),
    ).rejects.toThrow('Ya existe una parcela activa con ese nombre');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('rechaza desactivar parcela si tiene una campaña en curso', async () => {
    const { servicio, repo } = crearServicio({ tieneEnCurso: true });
    await expect(servicio.desactivar('p1')).rejects.toThrow(
      'campaña en curso',
    );
    await expect(
      servicio.update('p1', { activa: false }),
    ).rejects.toThrow('campaña en curso');
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('rechaza habilitar preventa en una parcela inactiva', async () => {
    const { servicio, repo } = crearServicio({
      parcelas: [parcelaDemo({ id: 'p1', activa: false })],
    });
    await expect(
      servicio.update('p1', { disponibleParaPreventa: true }),
    ).rejects.toThrow('parcela inactiva');
    expect(repo.update).not.toHaveBeenCalled();
  });

  describe('validacion de poligono en ParcelasService (AUD-030)', () => {
    it('acepta poligono valido del seed y calcula hectareas', async () => {
      const { servicio, repo } = crearServicio({ parcelas: [] });
      const creada = await servicio.create({
        nombre: 'Lote Seed',
        hectareas: 1,
        ubicacionTexto: 'Pailon Sur',
        poligono: {
          type: 'Polygon',
          coordinates: [
            [
              [-62.582, -17.742],
              [-62.578, -17.742],
              [-62.578, -17.738],
              [-62.582, -17.738],
              [-62.582, -17.742],
            ],
          ],
        },
      });
      expect(creada.hectareas).toBeGreaterThan(0);
      expect(repo.create).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['coordenadas null', [[null, null, null, null]]],
      [
        'vertices string',
        [
          [
            ['a', 'b'],
            ['c', 'd'],
            ['e', 'f'],
            ['a', 'b'],
          ],
        ],
      ],
      [
        'lng = 200',
        [
          [
            [200, -17.74],
            [-62.57, -17.74],
            [-62.57, -17.73],
            [200, -17.74],
          ],
        ],
      ],
      [
        'lat = 95',
        [
          [
            [-62.58, 95],
            [-62.57, -17.74],
            [-62.57, -17.73],
            [-62.58, 95],
          ],
        ],
      ],
      [
        '5000 vertices',
        [
          [
            ...Array.from({ length: 5000 }, (_, i) => {
              const a = (2 * Math.PI * i) / 5000;
              return [-62.58 + 0.005 * Math.cos(a), -17.74 + 0.005 * Math.sin(a)];
            }),
            [-62.58 + 0.005, -17.74],
          ],
        ],
      ],
    ])('rechaza con BadRequestException (%s)', async (_caso, coordinates) => {
      const { servicio, repo } = crearServicio({ parcelas: [] });
      await expect(
        servicio.create({
          nombre: 'Lote Malo',
          hectareas: 10,
          ubicacionTexto: 'Pailon Sur',
          poligono: {
            type: 'Polygon',
            coordinates: coordinates as unknown as number[][][],
          },
        }),
      ).rejects.toThrow();
      expect(repo.create).not.toHaveBeenCalled();
    });
  });
});
