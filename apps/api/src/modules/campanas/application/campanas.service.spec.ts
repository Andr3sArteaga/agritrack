const mockLoggerWarn = jest.fn();

jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    Inject: () => () => undefined,
    Optional: () => () => undefined,
    BadRequestException: class extends HttpError {},
    ConflictException: class extends HttpError {},
    NotFoundException: class extends HttpError {},
    Logger: jest.fn().mockImplementation(() => ({
      warn: mockLoggerWarn,
    })),
  };
});
jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import { EstadoCampana } from '../../../generated/prisma/enums';
import type { CultivoRepository } from '../../cultivos/domain/repositories/cultivo.repository';
import type { ParcelaRepository } from '../../parcelas/domain/repositories/parcela.repository';
import type { EntrenamientoService } from '../../prediccion/application/entrenamiento.service';
import { CampanaEntity } from '../domain/entities/campana.entity';
import type {
  CampanaRepository,
  DependenciasCampana,
} from '../domain/repositories/campana.repository';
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
  const crearServicio = (
    campanas: CampanaEntity[] = [campanaDemo()],
    opciones: {
      parcelaActiva?: boolean;
      dependencias?: Partial<DependenciasCampana>;
      entrenarAlCerrarCampana?: jest.Mock;
    } = {},
  ) => {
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
      delete: jest.fn().mockResolvedValue(undefined),
      contarDependencias: jest.fn().mockResolvedValue({
        actividades: 0,
        gastos: 0,
        presupuestos: 0,
        registrosCosecha: 0,
        ...opciones.dependencias,
      }),
    } as unknown as CampanaRepository;
    const parcelaRepo = {
      findById: jest
        .fn()
        .mockResolvedValue(
          opciones.parcelaActiva === undefined
            ? { id: 'p1' }
            : { id: 'p1', activa: opciones.parcelaActiva },
        ),
    } as unknown as ParcelaRepository;
    const cultivoRepo = {
      findById: jest.fn().mockResolvedValue({ id: 'cult1' }),
    } as unknown as CultivoRepository;
    const entrenamiento = opciones.entrenarAlCerrarCampana
      ? ({
          entrenarAlCerrarCampana: opciones.entrenarAlCerrarCampana,
        } as unknown as EntrenamientoService)
      : undefined;

    return {
      servicio: new CampanasService(
        campanaRepo,
        parcelaRepo,
        cultivoRepo,
        entrenamiento,
      ),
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

  it('rechaza crear campaña en una parcela desactivada (AUD-013)', async () => {
    const { servicio, campanaRepo } = crearServicio([], {
      parcelaActiva: false,
    });
    await expect(
      servicio.create({
        parcelaId: 'p1',
        cultivoId: 'cult1',
        temporada: 'Verano 2026',
        fechaInicio: '2026-11-01',
      }),
    ).rejects.toThrow('parcela desactivada');
    expect(campanaRepo.create).not.toHaveBeenCalled();
  });

  describe('transiciones de estado, null en PATCH y reentrenamiento (AUD-009/010/011)', () => {
    it('acepta PLANIFICADA -> EN_CURSO y EN_CURSO -> COSECHADA', async () => {
      const s1 = crearServicio([
        campanaDemo({ id: 'c1', estado: EstadoCampana.PLANIFICADA }),
      ]);
      const s2 = crearServicio([
        campanaDemo({ id: 'c2', estado: EstadoCampana.EN_CURSO }),
      ]);

      await s1.servicio.update('c1', { estado: EstadoCampana.EN_CURSO });
      await s2.servicio.update('c2', { estado: EstadoCampana.COSECHADA });
      expect(s1.campanaRepo.update).toHaveBeenCalledTimes(1);
      expect(s2.campanaRepo.update).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['PLANIFICADA -> COSECHADA', EstadoCampana.PLANIFICADA, EstadoCampana.COSECHADA],
      ['EN_CURSO -> PLANIFICADA', EstadoCampana.EN_CURSO, EstadoCampana.PLANIFICADA],
      ['COSECHADA -> EN_CURSO', EstadoCampana.COSECHADA, EstadoCampana.EN_CURSO],
      ['COSECHADA -> PLANIFICADA', EstadoCampana.COSECHADA, EstadoCampana.PLANIFICADA],
    ])('rechaza transición ilegal %s', async (_caso, actual, nuevo) => {
      const { servicio, campanaRepo } = crearServicio([
        campanaDemo({ id: 'c1', estado: actual }),
      ]);
      await expect(servicio.update('c1', { estado: nuevo })).rejects.toThrow(
        `de ${actual} a ${nuevo}`,
      );
      expect(campanaRepo.update).not.toHaveBeenCalled();
    });

    it('rechaza fechaFin null si se salta el DTO (nunca convierte a 1970)', async () => {
      const { servicio, campanaRepo } = crearServicio([
        campanaDemo({ id: 'c1', estado: EstadoCampana.PLANIFICADA }),
      ]);
      await expect(
        servicio.update('c1', { fechaFin: null as unknown as string }),
      ).rejects.toThrow('fechaFin no puede ser nula');
      expect(campanaRepo.update).not.toHaveBeenCalled();
    });

    it('si entrenarAlCerrarCampana falla, update responde OK y loguea warn', async () => {
      mockLoggerWarn.mockClear();
      const entrenarMock = jest
        .fn()
        .mockRejectedValue(new Error('Sin datos suficientes'));
      const { servicio } = crearServicio(
        [campanaDemo({ id: 'c1', estado: EstadoCampana.EN_CURSO })],
        { entrenarAlCerrarCampana: entrenarMock },
      );

      const res = await servicio.update('c1', {
        estado: EstadoCampana.COSECHADA,
      });
      expect(res.estado).toBe(EstadoCampana.COSECHADA);
      expect(mockLoggerWarn).toHaveBeenCalledTimes(1);
    });
  });

  describe('delete seguro (AUD-008)', () => {
    it.each([
      ['estado EN_CURSO', EstadoCampana.EN_CURSO, {}],
      ['estado COSECHADA', EstadoCampana.COSECHADA, {}],
      ['con actividades', EstadoCampana.PLANIFICADA, { actividades: 1 }],
      ['con gastos', EstadoCampana.PLANIFICADA, { gastos: 2 }],
      ['con presupuesto', EstadoCampana.PLANIFICADA, { presupuestos: 1 }],
      [
        'con registro de cosecha',
        EstadoCampana.PLANIFICADA,
        { registrosCosecha: 1 },
      ],
    ])('bloquea eliminar campaña %s', async (_caso, estado, dependencias) => {
      const { servicio, campanaRepo } = crearServicio(
        [campanaDemo({ id: 'c1', estado })],
        { dependencias },
      );

      await expect(servicio.delete('c1')).rejects.toThrow();
      expect(campanaRepo.delete).not.toHaveBeenCalled();
    });

    it('elimina una campaña PLANIFICADA sin dependencias', async () => {
      const { servicio, campanaRepo } = crearServicio([
        campanaDemo({ id: 'c1', estado: EstadoCampana.PLANIFICADA }),
      ]);

      await servicio.delete('c1');
      expect(campanaRepo.delete).toHaveBeenCalledWith('c1');
    });
  });
});
