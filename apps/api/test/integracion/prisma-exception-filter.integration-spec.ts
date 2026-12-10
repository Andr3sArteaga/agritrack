/**
 * PRUEBA DE INTEGRACION (AUD-007): verifica que errores reales de PostgreSQL
 * (P2002, P2003, P2025 y PrismaClientValidationError) sean manejados por
 * PrismaExceptionFilter y que Parcela/ContactoPrismaRepository ya no oculten
 * errores de validacion como falsos 404. Usa la base agritrack_test.
 */
jest.mock('@nestjs/common', () => {
  class HttpError extends Error {
    constructor(
      message?: string,
      public readonly status = 400,
    ) {
      super(message);
    }
  }
  return {
    Catch: () => () => undefined,
    Injectable: () => () => undefined,
    Inject: () => () => undefined,
    Optional: () => () => undefined,
    BadRequestException: class extends HttpError {
      constructor(msg?: string) {
        super(msg, 400);
      }
    },
    ConflictException: class extends HttpError {
      constructor(msg?: string) {
        super(msg, 409);
      }
    },
    NotFoundException: class extends HttpError {
      constructor(msg?: string) {
        super(msg, 404);
      }
    },
    HttpStatus: {
      BAD_REQUEST: 400,
      NOT_FOUND: 404,
      CONFLICT: 409,
      INTERNAL_SERVER_ERROR: 500,
    },
    Logger: jest.fn().mockImplementation(() => ({
      error: jest.fn(),
      warn: jest.fn(),
    })),
  };
});

jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

jest.mock('../../src/shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import type { ArgumentsHost } from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { CampanasService } from '../../src/modules/campanas/application/campanas.service';
import { CampanaPrismaRepository } from '../../src/modules/campanas/infrastructure/campana.prisma.repository';
import { ContactoPrismaRepository } from '../../src/modules/contactos/infrastructure/contacto.prisma.repository';
import { CultivoPrismaRepository } from '../../src/modules/cultivos/infrastructure/cultivo.prisma.repository';
import { ParcelaPrismaRepository } from '../../src/modules/parcelas/infrastructure/parcela.prisma.repository';
import { PrismaExceptionFilter } from '../../src/shared/filters/prisma-exception.filter';
import type { PrismaService } from '../../src/shared/prisma/prisma.service';

const URL_PRUEBAS =
  process.env.DATABASE_URL_TEST ??
  'postgresql://agritrack:agritrack@localhost:5433/agritrack_test?schema=public';

if (!/\/[^/?]*_test(\?|$)/.test(URL_PRUEBAS)) {
  throw new Error(
    'La prueba de integracion borra datos: la base debe terminar en "_test".',
  );
}

function crearHostCaptura() {
  let codigo = 0;
  let cuerpo: unknown = null;
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({
        status: (code: number) => {
          codigo = code;
          return {
            json: (body: unknown) => {
              cuerpo = body;
            },
          };
        },
      }),
    }),
  } as unknown as ArgumentsHost;

  return {
    host,
    resultado: () => ({ codigo, cuerpo }),
  };
}

describe('PrismaExceptionFilter + repositorios contra PostgreSQL real (agritrack_test)', () => {
  let prisma: PrismaClient;
  let filter: PrismaExceptionFilter;
  let campanasService: CampanasService;
  let campanaRepo: CampanaPrismaRepository;
  let parcelaRepo: ParcelaPrismaRepository;
  let contactoRepo: ContactoPrismaRepository;

  beforeAll(() => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: URL_PRUEBAS }),
    });
    const prismaService = prisma as unknown as PrismaService;
    filter = new PrismaExceptionFilter();
    campanaRepo = new CampanaPrismaRepository(prismaService);
    parcelaRepo = new ParcelaPrismaRepository(prismaService);
    const cultivoRepo = new CultivoPrismaRepository(prismaService);
    contactoRepo = new ContactoPrismaRepository(prismaService);
    campanasService = new CampanasService(campanaRepo, parcelaRepo, cultivoRepo);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE contactos, gastos, presupuestos, registros_cosecha, actividades, campanas, parcelas, cultivos, usuarios RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('DELETE /campanas/:id con presupuesto dispara P2003 y el filtro devuelve 409 sin filtrar nombres internos', async () => {
    const parcela = await prisma.parcela.create({
      data: { nombre: 'Lote Norte', hectareas: 20, ubicacionTexto: 'Pailon' },
    });
    const cultivo = await prisma.cultivo.create({ data: { nombre: 'Soya' } });
    const campana = await prisma.campana.create({
      data: {
        parcelaId: parcela.id,
        cultivoId: cultivo.id,
        temporada: 'Verano 2026',
        fechaInicio: new Date('2026-11-01T00:00:00.000Z'),
      },
    });
    await prisma.presupuesto.create({
      data: { campanaId: campana.id, montoTotal: 10000 },
    });

    let errorCapturado: unknown;
    try {
      await campanaRepo.delete(campana.id);
    } catch (error) {
      errorCapturado = error;
    }

    expect(errorCapturado).toBeDefined();
    const { host, resultado } = crearHostCaptura();
    filter.catch(errorCapturado as never, host);

    const { codigo, cuerpo } = resultado();
    expect(codigo).toBe(409);
    expect(cuerpo).toEqual({
      statusCode: 409,
      message:
        'No se puede completar la operación porque el registro está relacionado con otros datos.',
      error: 'Conflict',
    });
    expect(JSON.stringify(cuerpo)).not.toContain('presupuestos');
  });

  it('PATCH parcela con hectareas null ya no devuelve falso 404 y el filtro responde 400', async () => {
    const parcela = await prisma.parcela.create({
      data: { nombre: 'Lote Sur', hectareas: 15, ubicacionTexto: 'Pailon' },
    });

    let errorCapturado: unknown;
    try {
      await parcelaRepo.update(parcela.id, {
        hectareas: null as unknown as number,
      });
    } catch (error) {
      errorCapturado = error;
    }

    expect(errorCapturado).toBeDefined();
    expect(errorCapturado).not.toBeInstanceOf(NotFoundException);

    const { host, resultado } = crearHostCaptura();
    filter.catch(errorCapturado as never, host);

    expect(resultado()).toEqual({
      codigo: 400,
      cuerpo: {
        statusCode: 400,
        message: 'Datos inválidos en la solicitud.',
        error: 'Bad Request',
      },
    });
  });

  it('P2025 en ParcelaPrismaRepository y ContactoPrismaRepository sigue lanzando NotFoundException', async () => {
    await expect(
      parcelaRepo.update('id_inexistente', { nombre: 'Nuevo' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      contactoRepo.update('id_inexistente', { nombre: 'Nuevo' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('P2002 real al duplicar Cultivo.nombre se mapea a 409 sin filtrar columna ni índice', async () => {
    await prisma.cultivo.create({ data: { nombre: 'Sorgo' } });

    let errorCapturado: unknown;
    try {
      await prisma.cultivo.create({ data: { nombre: 'Sorgo' } });
    } catch (error) {
      errorCapturado = error;
    }

    const { host, resultado } = crearHostCaptura();
    filter.catch(errorCapturado as never, host);

    const { codigo, cuerpo } = resultado();
    expect(codigo).toBe(409);
    expect(cuerpo).toEqual({
      statusCode: 409,
      message: 'Ya existe un registro con esos datos.',
      error: 'Conflict',
    });
    expect(JSON.stringify(cuerpo)).not.toContain('cultivos');
  });

  it('No regresión: CampanasService.findById inexistente sigue lanzando NotFoundException original', async () => {
    await expect(campanasService.findById('inexistente')).rejects.toThrow(
      'Campana no encontrada',
    );
  });
});
