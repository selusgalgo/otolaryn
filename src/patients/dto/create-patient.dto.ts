import { Transform } from 'class-transformer';
import { toPhoneFormat } from '../../shared/phone.util';
import {
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  HOLDER_RELATIONSHIPS,
  type HolderRelationship,
  PATIENT_GENDERS,
  type PatientGender,
} from '../entities/patient.entity';
import {
  DRUG_ALLERGIES_STATUSES,
  type DrugAllergiesStatus,
} from '../drug-allergies.util';

// Trims whitespace before validation/storage. Without this, " 00000002B"
// and "00000002B" are different strings as far as the documentId unique
// index is concerned — a stray leading/trailing space (easy to fat-finger,
// or pasted in from somewhere) silently defeats the "no duplicate patient"
// guarantee. Found by the user creating a patient that looked identical to
// an existing one.
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreatePatientDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName: string;

  // Opcional: muchos pacientes reales no tienen DNI/NIE/pasaporte a mano
  // (~80% de las filas de la migración legada, por ejemplo) — no se
  // inventa un valor cuando falta, se deja vacío.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  documentId?: string;

  // Opcional: al dar una cita por teléfono a un paciente nuevo no se pide, y
  // la columna ya admite NULL por los pacientes importados sin ella. Los dos
  // formularios de alta de la web la dejan opcional.
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  // En un único formato (ver shared/phone.util.ts), que también quita los
  // espacios de los lados.
  @Transform(toPhoneFormat)
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  phone: string;

  // Muchas filas del legado traen dos teléfonos en una sola celda
  // ("645575702/955761278") — el importador los separa antes de llegar
  // aquí (ver patients-csv.util.ts), pero el campo en sí es un teléfono
  // secundario normal, igual de editable a mano que el primero.
  @IsOptional()
  @Transform(toPhoneFormat)
  @IsString()
  @MaxLength(30)
  phone2?: string;

  @IsOptional()
  @Transform(trim)
  @IsEmail()
  email?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  province?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(10)
  postalCode?: string;

  // 2000 no basta para el legado: la columna HISTORIA de pacientes.xls (que
  // se mapea aquí) llega hasta 11.548 caracteres en algunas filas reales.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20000)
  notes?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  // 5000: texto libre que también llega del importador desde ficheros
  // legados, donde estos campos a veces arrastran bastante historia.
  @MaxLength(5000)
  drugAllergies?: string;

  // Solo para marcar «Sin alergias conocidas» o volver a «Sin preguntar»;
  // escribir alergias ya las deja como registradas. Ver
  // applyDrugAllergiesChange.
  @IsOptional()
  @IsIn(DRUG_ALLERGIES_STATUSES)
  drugAllergiesStatus?: DrugAllergiesStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(5000)
  currentMedications?: string;

  // PROFESION del programa legado — solo lo rellena el asistente de
  // importación de Pacientes; también editable a mano desde la ficha.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  profession?: string;

  @IsOptional()
  @IsUUID()
  insuranceEntityId?: string;

  // Nº de tarjeta/póliza en la aseguradora privada. Texto libre: cada
  // aseguradora tiene su propio formato.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  insuranceNumber?: string;

  // null desde la ficha = volver a "sin indicar" (IsOptional deja pasar null).
  @IsOptional()
  @IsIn(PATIENT_GENDERS, { message: 'El género debe ser hombre o mujer' })
  gender?: PatientGender | null;

  // Titular del que este paciente es familiar a cargo, y el parentesco.
  // null en ambos = quitar el vínculo. Las reglas (misma clínica, sin
  // cadenas, parentesco obligatorio con titular) las aplica
  // PatientsService.assertHolder.
  @IsOptional()
  @IsUUID()
  holderPatientId?: string | null;

  @IsOptional()
  @IsIn(HOLDER_RELATIONSHIPS, {
    message: 'El parentesco debe ser hijo, conyuge u otro',
  })
  holderRelationship?: HolderRelationship | null;

  // "Número de historia" — el asistente de importación de Pacientes lo
  // rellena con el NUMHISTORIA del programa legado, cuando esa fila lo
  // trae. El formulario normal nunca lo envía: si llega undefined,
  // PatientsService.create le asigna automáticamente el siguiente número
  // libre de la secuencia del tenant (24/09/2026, a petición del usuario)
  // — sigue siendo opcional aquí solo para no bloquear ese camino explícito
  // del importador.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  legacyId?: string;

  // Manual override for "fecha de primera consulta" — the field is
  // normally computed from the patient's earliest clinical entry (see
  // PatientsService.findOneWithFirstConsultationDate), which can't be set
  // directly; this exists for the patients that visit predates any
  // recorded consulta (common for ones brought in by the legacy import).
  // null explicitly clears a previously-set override, reverting to the
  // computed value — IsOptional lets that null through untouched instead
  // of failing IsDateString.
  @IsOptional()
  @IsDateString()
  firstConsultationOverride?: string | null;
}
