import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsString,
  ValidateIf,
} from 'class-validator';
import { EstadoCampana } from '../../../../generated/prisma/enums';
import { recortarTexto } from '../../../../shared/validacion/transformaciones';

export class UpdateCampanaDto {
  @ApiPropertyOptional({ example: 'Verano 2025' })
  @ValidateIf((_, valor) => valor !== undefined)
  @Transform(recortarTexto)
  @IsString()
  @IsNotEmpty()
  temporada?: string;

  @ApiPropertyOptional({ example: '2025-11-01' })
  @ValidateIf((_, valor) => valor !== undefined)
  @IsDateString()
  fechaInicio?: string;

  @ApiPropertyOptional({ example: '2026-03-01' })
  @ValidateIf((_, valor) => valor !== undefined)
  @IsDateString()
  fechaFin?: string;

  @ApiPropertyOptional({ enum: EstadoCampana, default: EstadoCampana.PLANIFICADA })
  @ValidateIf((_, valor) => valor !== undefined)
  @IsEnum(EstadoCampana)
  estado?: EstadoCampana;
}
