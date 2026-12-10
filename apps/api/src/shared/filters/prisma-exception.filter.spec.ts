const clasesAtrapadas: unknown[] = [];
const mockLoggerError = jest.fn();

jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Catch:
      (...args: unknown[]) =>
      () => {
        clasesAtrapadas.push(...args);
        return undefined;
      },
    Injectable: () => () => undefined,
    NotFoundException: class extends HttpError {},
    HttpStatus: {
      BAD_REQUEST: 400,
      NOT_FOUND: 404,
      CONFLICT: 409,
      INTERNAL_SERVER_ERROR: 500,
    },
    Logger: jest.fn().mockImplementation(() => ({
      error: mockLoggerError,
    })),
  };
});

jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class {},
}));

jest.mock('../../generated/prisma/client', () => {
  const runtime = jest.requireActual('@prisma/client/runtime/client');
  return {
    Prisma: {
      PrismaClientKnownRequestError: runtime.PrismaClientKnownRequestError,
      PrismaClientValidationError: runtime.PrismaClientValidationError,
    },
  };
});

import type { ArgumentsHost } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { ContactoPrismaRepository } from '../../modules/contactos/infrastructure/contacto.prisma.repository';
import { ParcelaPrismaRepository } from '../../modules/parcelas/infrastructure/parcela.prisma.repository';
import type { PrismaService } from '../prisma/prisma.service';
import { PrismaExceptionFilter } from './prisma-exception.filter';

function crearHostMock() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

function errorConocido(
  code: string,
  message = 'Internal details on table usuarios_email_key',
  meta?: Record<string, unknown>,
) {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: '7.10.0',
    meta,
  });
}

describe('PrismaExceptionFilter', () => {
  let filter: PrismaExceptionFilter;

  beforeEach(() => {
    mockLoggerError.mockClear();
    filter = new PrismaExceptionFilter();
  });

  it('registra en @Catch solo errores de Prisma y no HttpException', () => {
    expect(clasesAtrapadas).toEqual([
      Prisma.PrismaClientKnownRequestError,
      Prisma.PrismaClientValidationError,
    ]);
  });

  it('mapea P2002 a 409 Conflict sin exponer detalles internos', () => {
    const { host, status, json } = crearHostMock();
    filter.catch(
      errorConocido('P2002', 'Unique constraint failed on usuarios_email_key', {
        target: ['email'],
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      message: 'Ya existe un registro con esos datos.',
      error: 'Conflict',
    });
    const cuerpo = JSON.stringify(json.mock.calls[0][0]);
    expect(cuerpo).not.toContain('usuarios_email_key');
    expect(cuerpo).not.toContain('email');
  });

  it('mapea P2003 a 409 Conflict sin exponer nombres de FK o tablas', () => {
    const { host, status, json } = crearHostMock();
    filter.catch(
      errorConocido(
        'P2003',
        'Foreign key constraint failed on presupuestos_campanaId_fkey',
        { field_name: 'campanaId' },
      ),
      host,
    );

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      message:
        'No se puede completar la operación porque el registro está relacionado con otros datos.',
      error: 'Conflict',
    });
    const cuerpo = JSON.stringify(json.mock.calls[0][0]);
    expect(cuerpo).not.toContain('presupuestos');
    expect(cuerpo).not.toContain('campanaId');
  });

  it('mapea P2025 a 404 Not Found sin exponer detalles internos', () => {
    const { host, status, json } = crearHostMock();
    filter.catch(
      errorConocido('P2025', 'Record to update not found in parcelas'),
      host,
    );

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'El registro solicitado no existe.',
      error: 'Not Found',
    });
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain('parcelas');
  });

  it('mapea PrismaClientValidationError a 400 Bad Request sin exponer campos', () => {
    const { host, status, json } = crearHostMock();
    const error = new Prisma.PrismaClientValidationError(
      'Argument `hectareas` must not be null.',
      { clientVersion: '7.10.0' },
    );

    filter.catch(error, host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: 'Datos inválidos en la solicitud.',
      error: 'Bad Request',
    });
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain('hectareas');
  });

  it('mapea códigos Prisma desconocidos a 500 y loguea el detalle en servidor', () => {
    const { host, status, json } = crearHostMock();
    filter.catch(
      errorConocido('P2024', 'Timed out fetching a new connection from pool', {
        connection_limit: 5,
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Ocurrió un error interno al procesar la solicitud.',
      error: 'Internal Server Error',
    });
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    const cuerpo = JSON.stringify(json.mock.calls[0][0]);
    expect(cuerpo).not.toContain('P2024');
    expect(cuerpo).not.toContain('connection');
  });
});

describe('Repositorios: solo P2025 se transforma en NotFoundException', () => {
  it('ParcelaPrismaRepository convierte P2025 en NotFoundException pero relanza otros errores', async () => {
    const p2025 = errorConocido('P2025');
    const validacion = new Prisma.PrismaClientValidationError(
      'Argument `hectareas` must not be null.',
      { clientVersion: '7.10.0' },
    );

    const prismaMock = {
      parcela: {
        update: jest
          .fn()
          .mockRejectedValueOnce(p2025)
          .mockRejectedValueOnce(validacion),
      },
      fotoParcela: {
        update: jest
          .fn()
          .mockRejectedValueOnce(p2025)
          .mockRejectedValueOnce(new Error('DB caída')),
        delete: jest
          .fn()
          .mockRejectedValueOnce(p2025)
          .mockRejectedValueOnce(validacion),
      },
    } as unknown as PrismaService;

    const repo = new ParcelaPrismaRepository(prismaMock);

    await expect(repo.update('p1', { nombre: 'X' })).rejects.toThrow(
      'Parcela no encontrada',
    );
    await expect(
      repo.update('p1', { hectareas: null as unknown as number }),
    ).rejects.toBe(validacion);

    await expect(
      repo.actualizarFoto('f1', { visibleEnPreventa: true }),
    ).rejects.toThrow('Foto no encontrada');
    await expect(
      repo.actualizarFoto('f1', { visibleEnPreventa: true }),
    ).rejects.toThrow('DB caída');

    await expect(repo.eliminarFoto('f1')).rejects.toThrow(
      'Foto no encontrada',
    );
    await expect(repo.eliminarFoto('f1')).rejects.toBe(validacion);
  });

  it('ContactoPrismaRepository convierte P2025 en NotFoundException pero relanza otros errores', async () => {
    const p2025 = errorConocido('P2025');
    const validacion = new Prisma.PrismaClientValidationError(
      'Argument `nombre` must not be null.',
      { clientVersion: '7.10.0' },
    );

    const prismaMock = {
      contacto: {
        update: jest
          .fn()
          .mockRejectedValueOnce(p2025)
          .mockRejectedValueOnce(validacion),
      },
    } as unknown as PrismaService;

    const repo = new ContactoPrismaRepository(prismaMock);

    await expect(repo.update('c1', { nombre: 'Ana' })).rejects.toThrow(
      'Contacto no encontrado',
    );
    await expect(
      repo.update('c1', { nombre: null as unknown as string }),
    ).rejects.toBe(validacion);
  });
});
