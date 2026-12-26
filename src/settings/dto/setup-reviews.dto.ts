import { IsBoolean, IsOptional } from 'class-validator';

// Marcar (true) o desmarcar (false) a mano la revisión de antecedentes o de
// aseguradoras. Lo que no se envía no cambia.
export class SetupReviewsDto {
  @IsOptional() @IsBoolean() antecedentes?: boolean;
  @IsOptional() @IsBoolean() insurers?: boolean;
}
