import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  ValidateIf,
} from 'class-validator';
import { TipoActividad } from '../../../../generated/prisma/enums';
import { recortarTexto } from '../../../../shared/validacion/transformaciones';

export class CreateActividadDto {
  @ApiProperty()
  @IsString()
  campanaId: string;

  @ApiProperty({ enum: TipoActividad })
  @IsEnum(TipoActividad)
  tipo: TipoActividad;

  @ApiProperty({ example: '2025-11-05' })
  @IsDateString()
  fecha: string;

  @ApiProperty({ example: 'Siembra de soya en surcos a 45cm' })
  @IsString()
  descripcion: string;

  @ApiPropertyOptional({ example: 'Semilla certificada' })
  @IsOptional()
  @IsString()
  insumo?: string;

  @ApiPropertyOptional({ example: 80 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  cantidad?: number;

  @ApiPropertyOptional({ example: 'kg/ha' })
  @IsOptional()
  @IsString()
  unidad?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  tercerizado?: boolean;

  @ApiPropertyOptional({ example: 'Sembradora John Deere 1990' })
  @IsOptional()
  @IsString()
  maquinariaUtilizada?: string;

  @ApiPropertyOptional({
    example: 3.2,
    description: 'Obligatorio cuando tipo = COSECHA',
  })
  @ValidateIf(
    (dto: CreateActividadDto) =>
      dto.tipo === TipoActividad.COSECHA || dto.rendimientoTnHa !== undefined,
  )
  @IsNumber()
  @IsPositive()
  rendimientoTnHa?: number;

  @ApiPropertyOptional({
    description: 'Id de la actividad que esta corrigiendo, si aplica',
  })
  @ValidateIf((_, valor) => valor !== undefined)
  @Transform(recortarTexto)
  @IsString()
  @IsNotEmpty()
  correccionDeId?: string;

  @ApiPropertyOptional({
    description: 'Obligatorio cuando correccionDeId esta presente',
  })
  @Transform(recortarTexto)
  @ValidateIf(
    (dto: CreateActividadDto) =>
      Boolean(dto.correccionDeId) || dto.motivoCorreccion !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  motivoCorreccion?: string;
}
