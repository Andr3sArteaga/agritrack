import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { TipoContacto } from '../../../../generated/prisma/enums';
import { recortarTexto } from '../../../../shared/validacion/transformaciones';

export class CreateContactoDto {
  @ApiProperty({ enum: TipoContacto })
  @IsEnum(TipoContacto)
  tipo: TipoContacto;

  @ApiProperty({ example: 'Juan Perez' })
  @Transform(recortarTexto)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nombre: string;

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
