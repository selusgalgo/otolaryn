import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Reasignar una consulta sin firmar a otro profesional (solo administradores):
// a quién y por qué.
export class ReassignClinicalEntryDto {
  @IsUUID()
  practitionerId: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Indica el motivo de la reasignación' })
  @MaxLength(500)
  reason: string;
}
