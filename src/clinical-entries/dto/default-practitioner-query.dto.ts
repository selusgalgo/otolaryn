import { IsDateString, IsOptional } from 'class-validator';

// GET /patients/:patientId/clinical-entries/default-practitioner: fecha y hora
// de la consulta (la del formulario), para buscar la cita de ese día.
export class DefaultPractitionerQueryDto {
  @IsOptional()
  @IsDateString()
  visitDate?: string;
}
