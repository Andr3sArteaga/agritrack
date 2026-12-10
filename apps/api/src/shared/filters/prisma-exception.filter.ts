import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../../generated/prisma/client';

type ErrorPrisma =
  | Prisma.PrismaClientKnownRequestError
  | Prisma.PrismaClientValidationError;

interface RespuestaErrorPrisma {
  statusCode: number;
  message: string;
  error: string;
}

@Catch(
  Prisma.PrismaClientKnownRequestError,
  Prisma.PrismaClientValidationError,
)
export class PrismaExceptionFilter implements ExceptionFilter<ErrorPrisma> {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(exception: ErrorPrisma, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const respuesta = this.mapearError(exception);
    response.status(respuesta.statusCode).json(respuesta);
  }

  private mapearError(exception: ErrorPrisma): RespuestaErrorPrisma {
    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Datos inválidos en la solicitud.',
        error: 'Bad Request',
      };
    }

    switch (exception.code) {
      case 'P2002':
        return {
          statusCode: HttpStatus.CONFLICT,
          message: 'Ya existe un registro con esos datos.',
          error: 'Conflict',
        };
      case 'P2003':
        return {
          statusCode: HttpStatus.CONFLICT,
          message:
            'No se puede completar la operación porque el registro está relacionado con otros datos.',
          error: 'Conflict',
        };
      case 'P2025':
        return {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'El registro solicitado no existe.',
          error: 'Not Found',
        };
      default:
        this.logger.error(
          `Error Prisma no mapeado (${exception.code}): ${exception.message}`,
          JSON.stringify(exception.meta ?? {}),
        );
        return {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Ocurrió un error interno al procesar la solicitud.',
          error: 'Internal Server Error',
        };
    }
  }
}
