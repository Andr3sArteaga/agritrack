import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString } from 'class-validator';
import { TipoContacto } from '../../../../generated/prisma/enums';

export class UpdateContactoDto {
  @ApiPropertyOptional({ enum: TipoContacto })
  @IsOptional()
  @IsEnum(TipoContacto)
  tipo?: TipoContacto;

  @ApiPropertyOptional({ example: 'Juan Perez' })
  @IsOptional()
  @IsString()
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
