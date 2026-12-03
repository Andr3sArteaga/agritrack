import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { EstadoCampana } from '../../../../generated/prisma/enums';

export class UpdateCampanaDto {
  @ApiPropertyOptional({ example: 'Verano 2025' })
  @IsOptional()
  @IsString()
  temporada?: string;

  @ApiPropertyOptional({ example: '2025-11-01' })
  @IsOptional()
  @IsDateString()
  fechaInicio?: string;

  @ApiPropertyOptional({ example: '2026-03-01' })
  @IsOptional()
  @IsDateString()
  fechaFin?: string;

  @ApiPropertyOptional({ enum: EstadoCampana, default: EstadoCampana.PLANIFICADA })
  @IsOptional()
  @IsEnum(EstadoCampana)
  estado?: EstadoCampana;
}
