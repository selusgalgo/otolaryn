import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateAppointmentDto {
  @IsDateString()
  scheduledAt: string;

  // No `= 30` class-property default here on purpose: UpdateAppointmentDto
  // extends this via PartialType, and class-transformer fills in class
  // defaults for properties absent from the incoming payload — so a PATCH
  // that only sends { status: 'cancelled' } would silently overwrite
  // durationMinutes back to 30 on every partial update. The actual create
  // default lives in AppointmentsService.create() (`dto.durationMinutes
  // ?? 30`), which only applies when the field is truly absent.
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(480)
  durationMinutes?: number;

  @IsOptional()
  @IsUUID()
  practitionerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  // «Urgencia fuera de horario»: se acepta aunque quien atiende no pase
  // consulta a esa hora (o esté ausente, o la clínica cierre). No salta el
  // solape con otra cita. Solo cuenta si de verdad cae fuera de horario.
  @IsOptional()
  @IsBoolean()
  outOfHoursUrgent?: boolean;

  // Del catálogo de tipos de cita (Configuración → Citas). La duración no
  // sale de aquí: se envía aparte y se puede cambiar a mano. null al editar:
  // quitarle el tipo.
  @IsOptional()
  @IsUUID()
  appointmentTypeId?: string | null;
}
