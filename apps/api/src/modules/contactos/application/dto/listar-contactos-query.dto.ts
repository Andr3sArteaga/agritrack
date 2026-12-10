import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { TipoContacto } from '../../../../generated/prisma/enums';
import { recortarTextoOpcional } from '../../../../shared/validacion/transformaciones';

export class ListarContactosQueryDto {
  @ApiPropertyOptional({ enum: TipoContacto })
  @IsOptional()
  @IsEnum(TipoContacto)
  tipo?: TipoContacto;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortarTextoOpcional)
  @IsString()
  search?: string;
}
