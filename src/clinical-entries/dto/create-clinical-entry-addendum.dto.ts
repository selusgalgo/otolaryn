import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Adenda a una consulta cerrada: qué se añade o corrige y por qué. Texto
// plano: la web lo pinta tal cual (sin HTML).
export class CreateClinicalEntryAddendumDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Indica el motivo de la adenda' })
  @MaxLength(500)
  reason: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Escribe el contenido de la adenda' })
  @MaxLength(20000)
  content: string;
}
