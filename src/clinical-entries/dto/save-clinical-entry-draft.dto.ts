import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { trim } from './create-clinical-entry.dto';

// Todos los campos son opcionales y chiefComplaint puede ir vacío: un borrador
// se guarda mientras se escribe, así que no se le exige lo que sí exige firmar
// la consulta (CreateClinicalEntryDto). Los topes de longitud son los mismos.
export class SaveClinicalEntryDraftDto {
  @IsOptional()
  @IsDateString()
  visitDate?: string;

  // Profesional responsable. En un borrador puede faltar todavía; se exige al
  // firmarlo (ver ClinicalEntryPractitionerService).
  @IsOptional()
  @IsUUID()
  practitionerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(6000)
  chiefComplaint?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12000)
  examinationFindings?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  diagnosis?: string;

  @IsOptional()
  @IsString()
  @MaxLength(6000)
  treatment?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  followUpNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12000)
  evolution?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12000)
  report?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  referringDoctor?: string;
}
