import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';

// Un tipo de cita tal como lo ofrece WhatsApp: los del catálogo marcados para
// WhatsApp, con los profesionales de WhatsApp que lo atienden (ver
// settings/appointment-types). Ya no se guardan en features.
export interface WhatsappVisitType {
  id: string;
  name: string;
  durationMinutes: number;
  practitionerIds: string[];
}

export class WhatsappHoursDto {
  @IsInt() @Min(0) @Max(6) weekday: number;
  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/) start: string;
  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/) end: string;
}

export class WhatsappFeaturesDto {
  @IsString() @MaxLength(300) welcome: string;
  // Vacío: WhatsApp da el teléfono de la clínica (Datos de la clínica). Solo
  // si se escribe uno, da ese en su lugar.
  @IsString() @MaxLength(40) receptionPhone: string;
  // Solo se usa con customReceptionHours; si no, WhatsApp da el horario real
  // de la clínica (Configuración → Horario).
  @IsString() @MaxLength(160) receptionHours: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  customReceptionHours?: boolean;
  @IsBoolean() reschedule: boolean;
  @IsBoolean() notifyReception: boolean;
  @IsInt() @Min(0) @Max(168) reminderHours: number;
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(128)
  @Matches(/^(?:[a-z][a-z0-9_]{0,127})?$/)
  reminderTemplateName?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/^(?:[a-z]{2,3}(?:_[A-Z]{2})?)?$/)
  reminderTemplateLanguage?: string;

  @IsBoolean() restrictHours: boolean;
  @IsArray()
  @ArrayMaxSize(28)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => WhatsappHoursDto)
  hours: WhatsappHoursDto[];
}

export const defaultWhatsappFeatures: WhatsappFeaturesDto = {
  welcome: '',
  receptionPhone: '',
  receptionHours: '',
  customReceptionHours: false,
  reschedule: false,
  notifyReception: false,
  reminderHours: 0,
  reminderTemplateName: '',
  reminderTemplateLanguage: 'es_ES',
  restrictHours: false,
  hours: [],
};
