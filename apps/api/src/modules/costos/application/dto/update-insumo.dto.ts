import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { TipoInsumo } from '../../../../generated/prisma/enums';
import { recortarTexto } from './recortar-texto';

/**
 * El precio NO se edita aqui: el historial de precios es de solo agregado
 * (POST /insumos/:id/precios).
 */
export class UpdateInsumoDto {
  @ApiPropertyOptional({ example: 'Semilla de soya' })
  @IsOptional()
  @Transform(recortarTexto)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre?: string;

  @ApiPropertyOptional({ enum: TipoInsumo, example: TipoInsumo.SEMILLA })
  @IsOptional()
  @IsEnum(TipoInsumo)
  tipo?: TipoInsumo;

  @ApiPropertyOptional({ example: 'kg', description: 'Unidad de medida (kg, L, ...)' })
  @IsOptional()
  @Transform(recortarTexto)
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  unidad?: string;

  @ApiPropertyOptional({ description: 'false = insumo descontinuado' })
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
