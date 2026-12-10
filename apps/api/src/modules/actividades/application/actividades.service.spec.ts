// @nestjs/* v12 es ESM-only y Jest corre en CJS (Node < 24.9): se mockean solo
// los decoradores/excepciones; la logica del servicio corre intacta.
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
import type { CampanaEntity } from '../../campanas/domain/entities/campana.entity';
import type { CampanaRepository } from '../../campanas/domain/repositories/campana.repository';
import type { ParcelaRepository } from '../../parcelas/domain/repositories/parcela.repository';
import type { ActividadEntity } from '../domain/entities/actividad.entity';
import type {
  ActividadRepository,
  CrearActividadData,
} from '../domain/repositories/actividad.repository';
import {
  construirActividad,
  construirCadena,
} from '../../../../test/helpers/cadena-integridad';
import type { CreateActividadDto } from './dto/create-actividad.dto';
import { ActividadesService } from './actividades.service';

const CAMPANA = { id: 'camp_1' } as CampanaEntity;
const RESPONSABLE_ID = 'user_1';

function crearServicio(
  existentes: ActividadEntity[],
  opciones: { existeCosecha?: boolean; parcelaActiva?: boolean } = {},
) {
  const crearConIntegridad = jest.fn(
    (data: CrearActividadData): Promise<ActividadEntity> => {
      const anterior = existentes[existentes.length - 1];
      return Promise.resolve(
        construirActividad(anterior.secuencia + 1, anterior.hash, data),
      );
    },
  );
  const actividades: ActividadRepository = {
    findAll: jest.fn(),
    findTodasOrdenadas: jest.fn(),
    findPorParcela: jest.fn(),
    findById: jest.fn((id: string) =>
      Promise.resolve(existentes.find((a) => a.id === id) ?? null),
    ),
    existeCosechaVigente: jest
      .fn()
      .mockResolvedValue(opciones.existeCosecha ?? false),
    crearConIntegridad,
  };
  const actualizarCampana = jest.fn();
  const campanas = {
    findById: jest.fn().mockResolvedValue(CAMPANA),
    update: actualizarCampana,
  } as unknown as CampanaRepository;
  const parcelas =
    opciones.parcelaActiva === undefined
      ? undefined
      : ({
          findById: jest
            .fn()
            .mockResolvedValue({ id: 'p1', activa: opciones.parcelaActiva }),
        } as unknown as ParcelaRepository);

  return {
    servicio: new ActividadesService(actividades, campanas, parcelas),
    actividades,
    actualizarCampana,
  };
}

const dtoCorreccion = (correccionDeId: string): CreateActividadDto => ({
  campanaId: 'camp_1',
  tipo: 'COSECHA',
  fecha: '2026-03-10',
  descripcion: 'Cosecha (corregida)',
  rendimientoTnHa: 3.3,
  correccionDeId,
  motivoCorreccion: 'Bascula mal calibrada',
});

describe('ActividadesService.crear — correcciones', () => {
  it('una correccion llama a crearConIntegridad con correccionDeId y motivo', async () => {
    const original = construirCadena(1, {
      1: { tipo: 'COSECHA', rendimientoTnHa: 3.1 },
    });
    const { servicio, actividades } = crearServicio(original);

    await servicio.crear(dtoCorreccion('act_1'), RESPONSABLE_ID);

    expect(actividades.crearConIntegridad).toHaveBeenCalledTimes(1);
    expect(actividades.crearConIntegridad).toHaveBeenCalledWith(
      expect.objectContaining({
        correccionDeId: 'act_1',
        motivoCorreccion: 'Bascula mal calibrada',
        rendimientoTnHa: 3.3,
        responsableId: RESPONSABLE_ID,
      }),
    );
  });

  it('crea un registro nuevo y no modifica el original', async () => {
    const [original] = construirCadena(1, {
      1: { tipo: 'COSECHA', rendimientoTnHa: 3.1 },
    });
    const copiaAntes = { ...original };
    const { servicio } = crearServicio([original]);

    const nueva = await servicio.crear(dtoCorreccion('act_1'), RESPONSABLE_ID);

    expect(nueva.id).not.toBe(original.id);
    expect(nueva.secuencia).toBeGreaterThan(original.secuencia);
    expect({ ...original }).toEqual(copiaAntes);
    expect(original.rendimientoTnHa).toBe(3.1);
  });

  it('el repositorio de actividades no expone ninguna operacion de update/delete', () => {
    const { actividades } = crearServicio(construirCadena(1));

    expect(Object.keys(actividades).sort()).toEqual([
      'crearConIntegridad',
      'existeCosechaVigente',
      'findAll',
      'findById',
      'findPorParcela',
      'findTodasOrdenadas',
    ]);
  });

  it('rechaza corregir una actividad inexistente sin crear nada', async () => {
    const { servicio, actividades } = crearServicio(construirCadena(1));

    await expect(
      servicio.crear(dtoCorreccion('no_existe'), RESPONSABLE_ID),
    ).rejects.toThrow('Actividad a corregir no encontrada');
    expect(actividades.crearConIntegridad).not.toHaveBeenCalled();
  });

  it('corregir una COSECHA no cambia el estado de la campana; una cosecha nueva si', async () => {
    const original = construirCadena(1, {
      1: { tipo: 'COSECHA', rendimientoTnHa: 3.1 },
    });
    const { servicio, actualizarCampana } = crearServicio(original);

    await servicio.crear(dtoCorreccion('act_1'), RESPONSABLE_ID);
    expect(actualizarCampana).not.toHaveBeenCalled();

    await servicio.crear(
      { ...dtoCorreccion('act_1'), correccionDeId: undefined, motivoCorreccion: undefined },
      RESPONSABLE_ID,
    );
    expect(actualizarCampana).toHaveBeenCalledWith('camp_1', {
      estado: EstadoCampana.COSECHADA,
    });
  });

  it('rechaza corrección de otra campaña o cambiando el tipo (AUD-001 / D5)', async () => {
    const original = construirCadena(1, {
      1: { campanaId: 'camp_1', tipo: 'SIEMBRA' },
    });
    const { servicio, actividades } = crearServicio(original);

    await expect(
      servicio.crear(
        {
          campanaId: 'camp_2',
          tipo: 'SIEMBRA',
          fecha: '2026-03-10',
          descripcion: 'Otra campana',
          correccionDeId: 'act_1',
          motivoCorreccion: 'Error',
        },
        RESPONSABLE_ID,
      ),
    ).rejects.toThrow('misma campaña');

    await expect(
      servicio.crear(dtoCorreccion('act_1'), RESPONSABLE_ID),
    ).rejects.toThrow('mismo tipo');
    expect(actividades.crearConIntegridad).not.toHaveBeenCalled();
  });

  it('rechaza corregir una actividad que ya fue corregida (AUD-002)', async () => {
    const [original] = construirCadena(1, {
      1: { tipo: 'COSECHA', rendimientoTnHa: 3.1 },
    });
    const noVigente = Object.assign(original, { vigente: false });
    const { servicio, actividades } = crearServicio([noVigente]);

    await expect(
      servicio.crear(dtoCorreccion('act_1'), RESPONSABLE_ID),
    ).rejects.toThrow('ya fue corregida');
    expect(actividades.crearConIntegridad).not.toHaveBeenCalled();
  });

  it('rechaza segunda COSECHA no-corrección cuando ya existe una vigente (AUD-016)', async () => {
    const { servicio, actividades } = crearServicio(construirCadena(1), {
      existeCosecha: true,
    });

    await expect(
      servicio.crear(
        {
          campanaId: 'camp_1',
          tipo: 'COSECHA',
          fecha: '2026-03-11',
          descripcion: 'Segunda cosecha',
          rendimientoTnHa: 3.5,
        },
        RESPONSABLE_ID,
      ),
    ).rejects.toThrow('ya tiene una cosecha registrada');
    expect(actividades.crearConIntegridad).not.toHaveBeenCalled();
  });

  it('rechaza motivoCorreccion si no hay correccionDeId (AUD-034)', async () => {
    const { servicio, actividades } = crearServicio(construirCadena(1));

    await expect(
      servicio.crear(
        {
          campanaId: 'camp_1',
          tipo: 'SIEMBRA',
          fecha: '2026-03-10',
          descripcion: 'Siembra normal',
          motivoCorreccion: 'No soy correccion',
        },
        RESPONSABLE_ID,
      ),
    ).rejects.toThrow('motivo de corrección solo aplica');
    expect(actividades.crearConIntegridad).not.toHaveBeenCalled();
  });

  it('en parcela desactivada bloquea labor nueva pero permite correcciones (AUD-013 / D7)', async () => {
    const original = construirCadena(1, {
      1: { tipo: 'COSECHA', rendimientoTnHa: 3.1 },
    });
    const { servicio, actividades } = crearServicio(original, {
      parcelaActiva: false,
    });

    await expect(
      servicio.crear(
        {
          campanaId: 'camp_1',
          tipo: 'SIEMBRA',
          fecha: '2026-03-10',
          descripcion: 'Labor nueva',
        },
        RESPONSABLE_ID,
      ),
    ).rejects.toThrow('parcela desactivada');
    expect(actividades.crearConIntegridad).not.toHaveBeenCalled();

    await servicio.crear(dtoCorreccion('act_1'), RESPONSABLE_ID);
    expect(actividades.crearConIntegridad).toHaveBeenCalledTimes(1);
  });
});
