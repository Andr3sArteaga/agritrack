import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';
import { recortarTexto } from '../../../../shared/validacion/transformaciones';

export class ListarActividadesQueryDto {
  @ApiProperty({ description: 'Id de la campana a consultar' })
  @Transform(recortarTexto)
  @IsString()
  @IsNotEmpty()
  campanaId!: string;
}
