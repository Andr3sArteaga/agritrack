import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  ValidateNested,
} from 'class-validator';
import { PoligonoDto } from './poligono.dto';

export class UpdateParcelaDto {
  @ApiPropertyOptional({ example: 'Parcela El Ceibo' })
  @IsOptional()
  @IsString()
  nombre?: string;

  @ApiPropertyOptional({ example: 25.5 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  hectareas?: number;

  @ApiPropertyOptional({ example: 'Km 12 carretera a Montero, Santa Cruz' })
  @IsOptional()
  @IsString()
  ubicacionTexto?: string;

  @ApiPropertyOptional({ example: -17.7833 })
  @IsOptional()
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional({ example: -63.1821 })
  @IsOptional()
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  disponibleParaPreventa?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  activa?: boolean;

  @ApiPropertyOptional({
    type: PoligonoDto,
    nullable: true,
    description: 'Enviar null para quitar el poligono de la parcela.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PoligonoDto)
  poligono?: PoligonoDto | null;
}
