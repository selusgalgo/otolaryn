import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Bodies sent by the n8n «Verania IA» workflow. `phoneNumberId` and
 * `telefonoWhatsapp` are filled by n8n from the WhatsApp webhook, never by the
 * language model: they identify the clinic and the verified sender.
 */
export class VeraniaClinicDto {
  @IsString() @Matches(/^\d{1,30}$/) phoneNumberId: string;
}

export class VeraniaSenderDto extends VeraniaClinicDto {
  @IsString() @Matches(/^\+[1-9]\d{7,14}$/) telefonoWhatsapp: string;
}

export class VeraniaPractitionersDto extends VeraniaClinicDto {
  @IsOptional() @IsIn(['primera_visita', 'revision']) tipo?:
    'primera_visita' | 'revision';
}

export class VeraniaSlotsDto extends VeraniaClinicDto {
  @IsString() @MaxLength(40) profesionalId: string;
  @IsOptional() @IsIn(['manana', 'tarde', 'cualquiera']) turno?:
    'manana' | 'tarde' | 'cualquiera';
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) desde?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(14) dias?: number;
  @IsOptional() @IsIn(['primera_visita', 'revision']) tipo?:
    'primera_visita' | 'revision';
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) hora?: string;
}

export class VeraniaBookingDto extends VeraniaSenderDto {
  /** The patient's real latest message, taken by n8n from the webhook. */
  @IsString() @MaxLength(1000) ultimoMensajePaciente: string;
  @IsOptional() @IsString() @MaxLength(1000) confirmacionPaciente?: string;
  @IsString() @MaxLength(40) profesionalId: string;
  @IsString()
  // Madrid local time if it comes without an offset (the model often drops it).
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/,
  )
  inicio: string;
  @IsIn(['primera_visita', 'revision']) tipo: 'primera_visita' | 'revision';
  @IsString() @MaxLength(200) nombre: string;
  @IsString() @MaxLength(30) telefono: string;
  @IsString() @MaxLength(40) aseguradoraId: string;
  @IsOptional() @IsString() @MaxLength(100) aseguradoraTexto?: string;
  @IsString() @MaxLength(300) motivo: string;
}

export class VeraniaCancelDto extends VeraniaSenderDto {
  @IsString() @MaxLength(40) citaId: string;
}

export class VeraniaReplyDto extends VeraniaSenderDto {
  @IsString() @Matches(/\S/) @MaxLength(4000) texto: string;
}

export class VeraniaTypingDto extends VeraniaClinicDto {
  @IsString() @MaxLength(320) messageId: string;
}
