jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    Inject: () => () => undefined,
    Optional: () => () => undefined,
    BadRequestException: class extends HttpError {},
    ConflictException: class extends HttpError {},
    NotFoundException: class extends HttpError {},
  };
});
jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import { EstadoCampana } from '../../../generated/prisma/enums';
import type { CultivoRepository } from '../../cultivos/domain/repositories/cultivo.repository';
import type { ParcelaRepository } from '../../parcelas/domain/repositories/parcela.repository';
import { CampanaEntity } from '../domain/entities/campana.entity';
import type { CampanaRepository } from '../domain/repositories/campana.repository';
import { CampanasService } from './campanas.service';

function campanaDemo(parcial: Partial<CampanaEntity> = {}): CampanaEntity {
  const ahora = new Date('2026-12-01T00:00:00.000Z');
  return new CampanaEntity(
    parcial.id ?? 'c1',
    parcial.parcelaId ?? 'p1',
    parcial.cultivoId ?? 'cult1',
    parcial.temporada ?? 'Verano 2026',
    parcial.fechaInicio ?? new Date('2026-08-01T00:00:00.000Z'),
    parcial.fechaFin !== undefined
      ? parcial.fechaFin
      : new Date('2026-12-01T00:00:00.000Z'),
    parcial.estado ?? EstadoCampana.EN_CURSO,
    parcial.createdAt ?? ahora,
    parcial.updatedAt ?? ahora,
  );
}

describe('CampanasService (validaciones de fechas)', () => {
  const crearServicio = (campanas: CampanaEntity[] = [campanaDemo()]) => {
    const campanaRepo = {
      findAll: jest.fn().mockResolvedValue(campanas),
      findById: jest
        .fn()
        .mockImplementation(async (id: string) =>
          campanas.find((c) => c.id === id) ?? null,
        ),
      findEnCursoByParcela: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation(async (data) =>
          campanaDemo({ id: 'c-nueva', ...data }),
        ),
      update: jest
        .fn()
        .mockImplementation(async (id, data) =>
          campanaDemo({ ...campanas.find((c) => c.id === id), ...data }),
        ),
    } as unknown as CampanaRepository;
    const parcelaRepo = {
      findById: jest.fn().mockResolvedValue({ id: 'p1' }),
    } as unknown as ParcelaRepository;
    const cultivoRepo = {
      findById: jest.fn().mockResolvedValue({ id: 'cult1' }),
    } as unknown as CultivoRepository;

    return {
      servicio: new CampanasService(campanaRepo, parcelaRepo, cultivoRepo),
      campanaRepo,
    };
  };

  it('rechaza crear campaña con fechaFin anterior a fechaInicio', async () => {
    const { servicio, campanaRepo } = crearServicio([]);
    await expect(
      servicio.create({
        parcelaId: 'p1',
        cultivoId: 'cult1',
        temporada: 'Verano 2026',
        fechaInicio: '2026-11-01',
        fechaFin: '2026-10-15',
      }),
    ).rejects.toThrow('fecha de fin no puede ser anterior');
    expect(campanaRepo.create).not.toHaveBeenCalled();
  });

  it('rechaza crear campaña si sus fechas se solapan con otra no cosechada', async () => {
    const { servicio, campanaRepo } = crearServicio([
      campanaDemo({
        id: 'c1',
        temporada: 'Verano 2026',
        fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
        fechaFin: new Date('2026-12-01T00:00:00.000Z'),
        estado: EstadoCampana.EN_CURSO,
      }),
    ]);

    await expect(
      servicio.create({
        parcelaId: 'p1',
        cultivoId: 'cult1',
        temporada: 'Invierno 2026',
        fechaInicio: '2026-11-15',
        fechaFin: '2027-03-01',
        estado: EstadoCampana.PLANIFICADA,
      }),
    ).rejects.toThrow('se solapan con la campaña "Verano 2026"');
    expect(campanaRepo.create).not.toHaveBeenCalled();
  });

  it('permite crear campaña si la anterior en esas fechas ya está COSECHADA', async () => {
    const { servicio, campanaRepo } = crearServicio([
      campanaDemo({
        id: 'c1',
        temporada: 'Verano 2026',
        fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
        fechaFin: new Date('2026-12-01T00:00:00.000Z'),
        estado: EstadoCampana.COSECHADA,
      }),
    ]);

    const creada = await servicio.create({
      parcelaId: 'p1',
      cultivoId: 'cult1',
      temporada: 'Verano 2026 B',
      fechaInicio: '2026-11-15',
      fechaFin: '2027-03-01',
      estado: EstadoCampana.EN_CURSO,
    });
    expect(creada.temporada).toBe('Verano 2026 B');
    expect(campanaRepo.create).toHaveBeenCalledTimes(1);
  });
});
