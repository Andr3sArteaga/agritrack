import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { TipoContacto } from '../../../../generated/prisma/enums';
import { recortarTexto } from '../../../../shared/validacion/transformaciones';

export class UpdateContactoDto {
  @ApiPropertyOptional({ enum: TipoContacto })
  @IsOptional()
  @IsEnum(TipoContacto)
  tipo?: TipoContacto;

  @ApiPropertyOptional({ example: 'Juan Perez' })
  @ValidateIf((_, valor) => valor !== undefined)
  @Transform(recortarTexto)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nombre?: string;

  @ApiPropertyOptional({ example: 'Transportes del Oriente' })
  @IsOptional()
  @IsString()
  empresa?: string;

  @ApiPropertyOptional({ example: '+591 70012345' })
  @IsOptional()
  @IsString()
  telefono?: string;

  @ApiPropertyOptional({ example: 'juan@transportesoriente.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: 'Prefiere coordinar por WhatsApp' })
  @IsOptional()
  @IsString()
  notas?: string;
}
