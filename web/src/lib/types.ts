export type PatientGender = "hombre" | "mujer";

export const PATIENT_GENDER_LABEL: Record<PatientGender, string> = {
  hombre: "Hombre",
  mujer: "Mujer",
};

export type HolderRelationship = "hijo" | "conyuge" | "otro";

export const HOLDER_RELATIONSHIP_LABEL: Record<HolderRelationship, string> = {
  hijo: "Hijo/a",
  conyuge: "Cónyuge",
  otro: "Otro",
};

export interface PatientLinkSummary {
  id: string;
  firstName: string;
  lastName: string;
  documentId: string | null;
  legacyId: string | null;
}

export type DrugAllergiesStatus =
  "sin_preguntar" | "sin_alergias" | "registradas";

export interface Patient {
  // Solo en la lista (withNextAppointment): la próxima cita pendiente que
  // puede ver quien la pide.
  nextAppointment?: { id: string; scheduledAt: string } | null;
  creationSource?: "unknown" | "manual" | "import" | "whatsapp";
  id: string;
  tenantId: string;
  firstName: string;
  lastName: string;
  documentId: string | null;
  // null en un paciente importado de un fichero legado que no traía fecha o
  // teléfono. El alta manual los sigue exigiendo.
  dateOfBirth: string | null;
  phone: string | null;
  phone2: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  notes: string | null;
  profession: string | null;
  drugAllergies: string | null;
  // «Registradas» (hay texto), «Sin alergias conocidas» (comprobado, con
  // fecha) o «Sin preguntar». Lo mantiene la API (drug-allergies.util.ts).
  drugAllergiesStatus: DrugAllergiesStatus;
  drugAllergiesReviewedAt: string | null;
  drugAllergiesReviewedBy: string | null;
  currentMedications: string | null;
  legacyId: string | null;
  insuranceEntityId: string | null;
  // Solo en los resultados de los buscadores (withInsuranceNames): null si no
  // tiene aseguradora; sin definir si no se ha podido saber.
  insuranceName?: string | null;
  // Nº de tarjeta/póliza en la aseguradora privada.
  insuranceNumber: string | null;
  // null = sin indicar.
  gender: PatientGender | null;
  // Familiar a cargo: su titular y el parentesco (ambos null si no lo es).
  holderPatientId: string | null;
  holderRelationship: HolderRelationship | null;
  // Solo en GET /patients/:id: el titular y los familiares a cargo.
  holder?: PatientLinkSummary | null;
  dependents?: (PatientLinkSummary & {
    holderRelationship: HolderRelationship | null;
  })[];
  // Manually editable — see the backend DTO comment for why this exists
  // alongside the computed value below instead of replacing it.
  firstConsultationOverride: string | null;
  // Computed (MIN of clinical_entries.visit_date) unless firstConsultationOverride
  // is set and earlier — see PatientsService.findOneWithFirstConsultationDate.
  // Only present on GET /patients/:id, not on list/search results.
  firstConsultationDate: string | null;
  createdAt: string;
  deletedAt: string | null;
}

export interface WhatsappBookingSettings {
  platformEnabled: boolean;
  clinicEnabled: boolean;
  askReason: boolean;
  horizonDays: number;
  leadMinutes: number;
  cancellationEnabled: boolean;
  cancellationNoticeHours: number;
  features: {
    welcome: string;
    // Vacío: WhatsApp da el de la clínica (clinicContact.phone).
    receptionPhone: string;
    // Solo se usa con customReceptionHours; si no, el horario real.
    receptionHours: string;
    customReceptionHours?: boolean;
    reschedule: boolean;
    notifyReception: boolean;
    reminderHours: number;
    reminderTemplateName: string;
    reminderTemplateLanguage: string;
    restrictHours: boolean;
    hours: { weekday: number; start: string; end: string }[];
  };
  practitionerIds: string[];
  // Lo que WhatsApp toma de la clínica si no se cambia expresamente.
  clinicContact?: { phone: string; hours: string };
}

// Puesta en marcha por hitos (GET /settings/setup-status, solo administración).
export interface SetupItem {
  key: string;
  label: string;
  done: boolean;
  required: boolean;
  // La sección exacta de Configuración donde se resuelve.
  href: string;
  hint?: string;
  // Se marca a mano: la revisión de antecedentes o de aseguradoras.
  manual?: boolean;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface SetupMilestone {
  key: "agenda" | "consultation" | "whatsapp";
  title: string;
  optional: boolean;
  status: "pending" | "in_progress" | "done" | "attention";
  items: SetupItem[];
}

export interface SetupState {
  milestones: SetupMilestone[];
  showOnDashboard: boolean;
  // El asistente de configuración. null: la clínica es anterior a él.
  assistant: {
    status: "pending" | "later" | "done" | null;
    confirmedSteps: string[];
  };
}

// La conexión de WhatsApp de la clínica (Configuración). «unavailable»: la API
// no la deja consultar a esta clínica.
export interface WhatsappConnection {
  status:
    | "not_connected"
    | "pending"
    | "ready"
    | "disconnected"
    | "error"
    | "unavailable";
  displayPhoneNumber?: string;
  lastCheckedAt?: string;
  lastCheckError?: string;
}

// Una edición de una consulta firmada: quién, cuándo y cada campo que
// cambió con su valor anterior y el nuevo. Solo la ven los administradores.
export interface ClinicalEntryRevision {
  id: string;
  clinicalEntryId: string;
  editedByUserId: string | null;
  editedByName: string;
  changes: Record<string, { before: string | null; after: string | null }>;
  createdAt: string;
}

export type ClinicalEntryStatus = "borrador" | "firmada" | "historica";

// Adenda de una consulta cerrada (firmada o anterior a la firma): la única
// forma de cambiarla. GET/POST /clinical-entries/:id/addenda.
export interface ClinicalEntryAddendum {
  id: string;
  clinicalEntryId: string;
  authorUserId: string | null;
  authorName: string;
  reason: string;
  content: string;
  createdAt: string;
}

// Reasignación de un borrador a otro profesional, hecha por un
// administrador. GET /clinical-entries/:id/reassignments.
export interface ClinicalEntryReassignment {
  id: string;
  clinicalEntryId: string;
  fromPractitionerUserId: string | null;
  fromPractitionerName: string | null;
  toPractitionerUserId: string | null;
  toPractitionerName: string | null;
  byUserId: string | null;
  byName: string;
  reason: string;
  createdAt: string;
}

export interface ClinicalEntry {
  id: string;
  tenantId: string;
  patientId: string;
  authorUserId: string;
  visitDate: string;
  chiefComplaint: string | null;
  examinationFindings: string | null;
  diagnosis: string | null;
  treatment: string | null;
  followUpNotes: string | null;
  // Plantilla de cirugía (ver lib/consultation-template.ts).
  evolution: string | null;
  report: string | null;
  referringDoctor: string | null;
  // Solo para recepción, que recibe los campos clínicos vacíos: si hay
  // tratamiento o informe que imprimir.
  hasTreatment?: boolean;
  hasReport?: boolean;
  // Resolved by the backend from authorUserId regardless of that user's
  // current active status — unlike the "bookable" practitioner list used
  // for picking who to book a new appointment with, a past consulta's
  // author should keep showing correctly even once they're deactivated.
  // Present on GET /patients/:patientId/clinical-entries (list) and on
  // GET /clinical-entries/:id; null if the author's own row is somehow gone.
  authorName: string | null;
  // "Dr." o "Dra." del autor, resuelto junto a authorName (misma consulta,
  // mismo caso de null).
  authorHonorific: Honorific | null;
  // Profesional responsable (pasa consulta), que puede no ser quien la
  // escribió (authorUserId). Solo un borrador puede no tenerlo todavía. Ver
  // lib/consultation-people.ts para cómo se muestran los dos.
  practitionerUserId: string | null;
  practitionerName: string | null;
  practitionerHonorific: Honorific | null;
  // "borrador" mientras se está escribiendo (solo lo ven su autor, su
  // responsable y los administradores; con contenido no caduca nunca);
  // "firmada" cuando la firma su profesional responsable; "historica" para
  // las anteriores a la firma (fase 2): cerradas igual, pero nunca se
  // muestran como firmadas ni con un firmante inventado. Ver
  // lib/consultation-signature.ts.
  status: ClinicalEntryStatus;
  // Último guardado del borrador; null si está cerrada.
  draftUpdatedAt: string | null;
  // Firma: fecha y hora, y quién (siempre el responsable: la base de datos
  // lo exige, así que su nombre es practitionerName). null si no está
  // firmada.
  signedAt: string | null;
  signedByUserId: string | null;
  // Cita de la que sale la consulta («Iniciar consulta»), si la hay.
  appointmentId: string | null;
  // Archivos adjuntos (PDF e imágenes). Solo viene en el listado de la ficha.
  attachmentCount?: number;
  createdAt: string;
}

export interface ClinicalEntryAttachment {
  id: string;
  clinicalEntryId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByUserId: string;
  createdAt: string;
}

export type AppointmentStatus =
  | "scheduled"
  | "confirmed"
  | "arrived"
  | "in_consultation"
  | "completed"
  | "cancelled"
  | "no_show";

export interface Appointment {
  id: string;
  tenantId: string;
  patientId: string;
  practitionerId: string | null;
  // Resolved by the backend from practitionerId regardless of that user's
  // current active status — see ClinicalEntry.authorName for the same
  // reasoning. Present on GET /appointments (list) and GET /appointments/:id.
  practitionerName: string | null;
  // "Dr." o "Dra." del profesional, resuelto junto a practitionerName.
  practitionerHonorific: Honorific | null;
  // Nombre del paciente, resuelto por el backend; null si el paciente está
  // dado de baja. Present on GET /appointments (list) and GET /appointments/:id.
  patientName: string | null;
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  notes: string | null;
  // Dada a propósito fuera del horario de quien atiende.
  outOfHoursUrgent: boolean;
  // Del catálogo de tipos de cita; puede estar ya fuera de él.
  appointmentTypeId: string | null;
  // Su nombre, resuelto por el backend en la lista y el detalle.
  appointmentTypeName?: string | null;
  // La consulta que salió de la cita («Iniciar consulta»), en la lista y el
  // detalle: decide si el botón dice «Iniciar», «Seguir» o «Ver consulta».
  // Recepción nunca recibe 'borrador'.
  consultationStatus?: ClinicalEntryStatus | null;
  // Cómo se dio: a mano, por WhatsApp o, las anteriores a registrarlo,
  // 'unknown'. Llega en la lista y en el detalle.
  bookingSource?: "unknown" | "manual" | "whatsapp";
  createdAt: string;
}

// Una cita en las listas de Inicio y la Agenda y en su panel.
export type AgendaAppointment = Omit<Appointment, "tenantId" | "createdAt">;

// Catálogo de tipos de cita (Configuración → Citas), el mismo para la Agenda y
// WhatsApp. practitionerIds vacío: lo atiende cualquiera que pase consulta.
export interface AppointmentType {
  id: string;
  name: string;
  durationMinutes: number;
  practitionerIds: string[];
  whatsapp: boolean;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type Role = "superadmin" | "admin" | "profesional" | "recepcion";

// Only meaningful when role is "admin" — an owner/manager who also
// practices or also staffs the front desk, without losing admin access.
export type StaffFunction = "profesional" | "recepcion";

// Cómo se antepone el nombre de un médico en pantalla. Solo se usa con quien
// ejerce como médico; "Dr." por defecto.
// Vacío: se ha elegido que no lleve ninguno.
export type Honorific = "Dr." | "Dra." | "";

export interface Me {
  firstName: string;
  lastName: string;
  role: Role;
  // Only meaningful for role "profesional" — always true for every other
  // role. An admin-controlled toggle, not tied to `active`.
  agendaAccess: boolean;
  // Con el rol y la función adicional se sabe si el usuario actual ejerce como
  // médico, y con el tratamiento cómo se antepone su nombre ("Dr."/"Dra.").
  honorific: Honorific;
  staffFunction: StaffFunction | null;
}

export interface TodayDashboard {
  // Omitted (null), not just empty, for a profesional an admin has turned
  // Agenda access off for — see AgendaAccessGuard on the backend.
  appointments: Appointment[] | null;
  // Omitted (null), not just empty, for recepcion — that role has no
  // access to clinical content at all.
  // Con el nombre del paciente (null si está dado de baja).
  clinicalEntries: (ClinicalEntry & { patientName: string | null })[] | null;
  // Borradores de consulta pendientes, todos y sin caducidad (los que escribe
  // o de los que es responsable; todos los de la clínica para un
  // administrador, ordenados por profesional responsable). null para
  // recepción, que no los ve nunca.
  drafts: (ClinicalEntry & { patientName: string | null })[] | null;
  // La última consulta anterior de cada paciente con cita hoy (null: ninguna),
  // por id. null para recepción y para quien no tiene Agenda.
  lastVisits: Record<string, string | null> | null;
}

export interface AppUser {
  id: string;
  tenantId: string | null;
  email: string;
  username: string | null;
  firstName: string;
  lastName: string;
  role: Role;
  staffFunction: StaffFunction | null;
  honorific: Honorific;
  active: boolean;
  agendaAccess: boolean;
  createdAt: string;
  // Solo para administración y plataforma.
  twoFactorEnabled?: boolean;
}

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
  trustedDevices: number;
}

export interface TwoFactorEvent {
  id: string;
  userId: string | null;
  userName: string;
  actorId: string | null;
  actorName: string;
  event:
    | "enabled"
    | "disabled"
    | "reset"
    | "recovery_code_used"
    | "recovery_codes_renewed";
  createdAt: string;
}

export interface Tenant {
  id: string;
  name: string;
  createdAt: string;
}

export interface AccountProfile {
  firstName: string;
  lastName: string;
  username: string | null;
  email: string;
  role: Role;
  // La vista de la Agenda que dejó elegida.
  agendaView: "month" | "week" | "day";
}

// Weekly recurring, whole-clinic schedule — index 0=Monday..6=Sunday. A day
// with an empty slots array is closed.
export interface TimeSlot {
  startTime: string;
  endTime: string;
}

export interface DaySchedule {
  weekday: number;
  slots: TimeSlot[];
}

export interface PractitionerSchedule {
  practitionerId: string;
  days: DaySchedule[];
}

// Vacaciones, ausencias y festivos. Sin horas, días enteros; con ellas, ese
// tramo de cada día del periodo.
export interface Absence {
  // null: toda la clínica.
  practitionerId: string | null;
  // "YYYY-MM-DD", los dos incluidos.
  startsOn: string;
  endsOn: string;
  startTime: string | null;
  endTime: string | null;
  // Nombre del festivo, si lo es.
  holiday?: string | null;
}

// Un turno por fechas: del primer al último día, ambos incluidos, esa semana
// sustituye a su horario de siempre.
export interface SchedulePeriod {
  // null solo en lo que recibe un profesional: es su propio turno.
  practitionerId: string | null;
  startsOn: string;
  endsOn: string;
  days: DaySchedule[];
}

export interface SchedulePeriodDetail extends SchedulePeriod {
  id: string;
  practitionerId: string;
}

export interface Schedule {
  days: DaySchedule[];
  // Solo en GET /settings/schedule. A un profesional le llega su propio horario
  // en `days`, sus turnos por fechas y sus ausencias como si fueran de la
  // clínica.
  practitioners?: PractitionerSchedule[];
  periods?: SchedulePeriod[];
  absences?: Absence[];
}

export interface AbsenceDetail extends Absence {
  id: string;
  reason: string | null;
}

// Configuración: los horarios propios y los turnos por fechas tal como se
// guardaron.
export interface PractitionerSchedules {
  practitioners: PractitionerSchedule[];
  periods: SchedulePeriodDetail[];
  absences: AbsenceDetail[];
}

// Un tramo de ausencia o de cierre en un día: sin horas, el día entero.
export interface RosterBlock {
  startTime: string | null;
  endTime: string | null;
}

export interface RosterPractitionerDay {
  date: string;
  // Cuándo pasa consulta ese día, ya recortado al horario de la clínica.
  slots: TimeSlot[];
  // Si ese día manda un turno por fechas.
  period: boolean;
  absences: RosterBlock[];
}

// GET /settings/roster y /settings/my-schedule: el mes de cada profesional,
// sin motivos.
export interface Roster {
  month: string;
  days: {
    date: string;
    closures: (RosterBlock & { holiday: string | null })[];
  }[];
  practitioners: {
    practitionerId: string;
    firstName: string;
    lastName: string;
    honorific: Honorific | null;
    days: RosterPractitionerDay[];
  }[];
}

// Una cita futura que ya no cabe en el horario de quien la atiende.
export interface AppointmentOutsideSchedule {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  patientName: string | null;
  practitionerId: string | null;
  practitionerName: string | null;
  practitionerHonorific: Honorific | null;
  reason: "practitioner-hours" | "absence" | "closure";
}

// «Citas sin cerrar»: pasaron en los últimos 30 días y siguen pendientes o con
// el paciente en la clínica. GET /appointments/unclosed lista las más recientes
// y da el total.
export interface UnclosedAppointment {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  patientName: string | null;
  practitionerName: string | null;
  practitionerHonorific: Honorific | null;
}

export interface UnclosedAppointments {
  total: number;
  data: UnclosedAppointment[];
}

// Festivos de la clínica (Configuración → Horarios y ausencias).
export interface Holiday {
  id: string;
  date: string;
  name: string;
  scope: "national" | "regional" | "local";
}

export interface HolidaySettings {
  region: string | null;
  regions: { code: string; name: string }[];
  officialYears: number[];
  holidays: Holiday[];
}

export interface TenantSchedule extends Schedule {
  tenantName: string;
}

// Configuración → Citas: las duraciones que se ofrecen al dar una cita y cuál
// sale elegida, que siempre es una de ellas.
export interface AppointmentDefaults {
  defaultDurationMinutes: number;
  durationOptions: number[];
}

export interface TenantAppointmentDefaults extends AppointmentDefaults {
  tenantName: string;
}

// Identity shown on exported PDFs (ficha de paciente, tratamiento) — see
// Configuración → Perfil de la clínica. logo is a data: URI (base64) or
// null, never a file path/URL — see the backend's own comment on
// Tenant.logo for why.
export interface ClinicProfile {
  name: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  // CIF, email, web y nº de registro sanitario: opcionales, y en los PDF
  // solo salen si están rellenos.
  taxId: string | null;
  email: string | null;
  website: string | null;
  healthRegistryNumber: string | null;
  logo: string | null;
}

// Panel Eiduo → Datos de facturación: who collects Mederi's fees, printed as
// "Acreedor" on every SEPA mandate (backend: CreditorProfile).
export interface CreditorProfile {
  name: string;
  taxId: string;
  address: string;
  postalCode: string;
  city: string;
  province: string;
  country: string;
  email: string;
  phone: string;
  website: string | null;
  sepaCreditorId: string;
}

// State of the digital certificate (.p12) the server signs documents with —
// see PdfSignerService on the backend. Dates arrive as ISO strings.
// `source`: uploaded from this panel, or set in the server's environment.
export type CertificateSource = "upload" | "env";

export type CreditorCertificateStatus =
  | { configured: false }
  | {
      configured: true;
      usable: false;
      error: string;
      source: CertificateSource;
    }
  | {
      configured: true;
      usable: true;
      source: CertificateSource;
      certificate: {
        subject: string;
        subjectSerial: string | null;
        issuer: string;
        serialNumber: string;
        sha256Fingerprint: string;
        validFrom: string;
        validTo: string;
      };
      daysLeft: number;
      expiringSoon: boolean;
      // false = issued to a different NIF than the creditor on the mandates.
      matchesCreditorTaxId: boolean;
    };

export type SepaMandateStatus = "pendiente" | "firmada" | "cancelada";
export type SepaSignatureMethod = "web" | "certificate";

// What the creditor keeps as proof of consent for a signed mandate.
export interface SepaSignatureEvidence {
  method: SepaSignatureMethod;
  signedAt: string;
  ip: string | null;
  userAgent: string | null;
  issuedPdfSha256: string;
  signedPdfSha256: string;
  // Certificate that signed the document before it reached the client; null
  // when none was configured at the time.
  creditorSeal?: {
    subject: string;
    serialNumber: string;
    sha256Fingerprint: string;
  } | null;
  typedName?: string;
  fileName?: string;
  // Certificate route: the signed file begins with the exact bytes we issued.
  // false means the signer re-saved the document — worth a manual look.
  extendsIssuedPdf?: boolean;
}

// One per clinic — the clinic owner (or their company) is the debtor.
// reference (MED-0001-2026) is assigned by the API on creation, never sent.
// The debtor data (holderName … bic) is filled in by the client through the
// signing link, so it's null until then.
export interface SepaMandate {
  id: string;
  reference: string;
  status: SepaMandateStatus;
  holderName: string | null;
  holderTaxId: string | null;
  clinicName: string;
  signerName: string | null;
  signerPosition: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  email: string | null;
  phone: string | null;
  iban: string | null;
  bic: string | null;
  planName: string;
  monthlyBase: number;
  vatPercent: number;
  irpfPercent: number;
  firstChargeDate: string; // YYYY-MM-DD
  tokenExpiresAt: string | null;
  issuedAt: string | null;
  signedAt: string | null;
  signatureMethod: SepaSignatureMethod | null;
  signatureEvidence: SepaSignatureEvidence | null;
  cancelledAt: string | null;
  updatedAt: string;
}

export interface TenantSepaMandate {
  tenantName: string;
  clinicDefaults: { clinicName: string; phone: string | null };
  mandate: SepaMandate | null;
}

// What the public signing page (/sepa/[token]) receives — see
// PublicSepaView on the backend.
export interface PublicSepaView {
  status: "pendiente" | "firmada";
  reference: string;
  clinicName: string;
  planName: string;
  firstChargeDate: string;
  amounts: {
    baseCents: number;
    vatCents: number;
    irpfCents: number;
    totalCents: number;
  };
  vatPercent: number;
  irpfPercent: number;
  creditor: {
    name: string;
    taxId: string;
    address: string;
    postalCode: string;
    city: string;
    province: string;
    email: string;
    phone: string;
    website: string | null;
    sepaCreditorId: string;
  };
  debtor: {
    holderName: string | null;
    holderTaxId: string | null;
    signerName: string | null;
    signerPosition: string | null;
    address: string | null;
    postalCode: string | null;
    city: string | null;
    province: string | null;
    country: string | null;
    email: string | null;
    phone: string | null;
    iban: string | null;
    bic: string | null;
  };
  readyToSign: boolean;
  issuedAt: string | null;
  signedAt: string | null;
  signatureMethod: SepaSignatureMethod | null;
  expiresAt: string | null;
}

// Configuración → Seguridad — see Tenant.deviceLockEnabled/deviceSecretHash.
// hasCredential never exposes the secret itself, just whether one exists
// (the raw token is only ever returned once, by generateDeviceCredential).
export interface DeviceLock {
  enabled: boolean;
  hasCredential: boolean;
}

export type AntecedenteCategory = "personal" | "familiar";

export interface AntecedenteType {
  id: string;
  tenantId: string;
  name: string;
  category: AntecedenteCategory;
  active: boolean;
  displayOrder: number;
  // En cuántos pacientes está marcado (GET /antecedente-types).
  inUse?: number;
}

// The row's mere presence in a patient's list means "marcado" — see the
// backend entity comment (patient-antecedente.entity.ts).
export interface PatientAntecedente {
  id: string;
  tenantId: string;
  patientId: string;
  antecedenteTypeId: string;
  detalle: string | null;
  createdAt: string;
}

export interface InsuranceEntity {
  id: string;
  tenantId: string;
  name: string;
  // Desactivada: no se ofrece en fichas nuevas y sigue en las que la tienen.
  active: boolean;
  // En cuántas fichas y consultas está (GET /insurance-entities).
  inUse?: number;
  createdAt: string;
}

// Consentimientos (ver src/consents en la API). Los textos los escribe la
// clínica; cada firma guarda su propia copia.
export type ConsentKind =
  "informativa" | "comunicaciones" | "imagen" | "procedimiento";

export interface ConsentTemplate {
  id: string;
  kind: ConsentKind;
  title: string;
  body: string;
  version: number;
  updatedAt: string;
}

export interface PatientConsentSummary {
  id: string;
  // El texto de Configuración del que sale (null si ya no existe).
  templateId: string | null;
  kind: ConsentKind;
  title: string;
  templateVersion: number;
  accepted: boolean;
  signerType: "paciente" | "representante";
  signerName: string;
  representativeRelation: string | null;
  signatureMethod: "trazo" | "nombre";
  collectedByName: string;
  signedAt: string;
  revokedAt: string | null;
  revokedByName: string | null;
  // Lo decide la API según el rol (recepción no abre un procedimiento; solo
  // quien pasa consulta lo revoca).
  canRead: boolean;
  canRevoke: boolean;
}

export interface PatientConsentsView {
  consents: PatientConsentSummary[];
  // Los que el usuario actual puede recoger, con su texto.
  templates: Pick<
    ConsentTemplate,
    "id" | "kind" | "title" | "body" | "version"
  >[];
  privacyNotice: "none" | "pending" | "signed";
}

// Registro de accesos (solo administración).
export interface AccessLogRow {
  id: string;
  occurredAt: string;
  userId: string;
  userName: string;
  userRole: string;
  patientId: string;
  patientName: string | null;
  clinicalEntryId: string | null;
  visitDate: string | null;
  action: "ficha" | "consulta" | "pdf";
  detail: "ficha" | "tratamiento" | "informe" | "consentimiento" | null;
}
