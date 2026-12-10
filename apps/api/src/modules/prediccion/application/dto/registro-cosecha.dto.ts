import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { recortarTexto } from '../../../../shared/validacion/transformaciones';
import type { OrigenDatos, RegistroCosechaCampana } from '../../domain/modelo-rendimiento';

const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export class GuardarRegistroCosechaDto {
  @ApiPropertyOptional({ example: 25.5, description: 'Hectáreas sembradas' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  haSembradas?: number;

  @ApiPropertyOptional({ example: '6410', nullable: true })
  @IsOptional()
  @ValidateIf((_, valor) => valor !== null)
  @IsString()
  @MaxLength(100)
  variedad?: string | null;

  @ApiPropertyOptional({ example: '2026-11-10', nullable: true })
  @IsOptional()
  @Transform(recortarTexto)
  @ValidateIf((_, valor) => valor !== null && valor !== '')
  @Matches(FORMATO_FECHA, {
    message: 'fechaSiembra debe tener formato AAAA-MM-DD',
  })
  @IsISO8601(
    { strict: true },
    { message: 'fechaSiembra debe ser una fecha que exista' },
  )
  fechaSiembra?: string | null;

  @ApiPropertyOptional({ example: 25.5, description: 'Hectáreas cosechadas' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  haCosechadas?: number;

  @ApiPropertyOptional({ example: 52.3, description: 'Toneladas totales cosechadas' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  toneladas?: number;

  @ApiPropertyOptional({ example: '2027-03-10' })
  @IsOptional()
  @Transform(recortarTexto)
  @Matches(FORMATO_FECHA, {
    message: 'fechaCosecha debe tener formato AAAA-MM-DD',
  })
  @IsISO8601(
    { strict: true },
    { message: 'fechaCosecha debe ser una fecha que exista' },
  )
  fechaCosecha?: string;
}

export class RegistroCosechaResponseDto implements RegistroCosechaCampana {
  @ApiProperty() id!: string;
  @ApiProperty() campanaId!: string;
  @ApiProperty({ nullable: true }) variedad!: string | null;
  @ApiProperty({ nullable: true }) fechaSiembra!: Date | null;
  @ApiProperty() haSembradas!: number;
  @ApiProperty({ nullable: true }) fechaCosecha!: Date | null;
  @ApiProperty({ nullable: true }) haCosechadas!: number | null;
  @ApiProperty({ nullable: true }) toneladas!: number | null;
  @ApiProperty({ enum: ['demo_enmascarado', 'real'] }) origen!: OrigenDatos;
  @ApiProperty() updatedAt!: Date;
}
