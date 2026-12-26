import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ConsultationTemplate } from '../../clinical-entries/consultation-template';

@Entity({ schema: 'iam', name: 'tenants' })
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  // Schedule lives in ClinicHour (iam.clinic_hours), one row per open time
  // slot — see that entity.

  // Pre-fills a new appointment's duration (AppointmentsService.create(),
  // and the web form's own field) when the request doesn't specify one.
  // 5-480 is the same hard technical floor/ceiling CreateAppointmentDto
  // enforces on every appointment regardless of this setting — this is a
  // per-clinic default, not a replacement for that bound.
  @Column({ name: 'default_appointment_duration_minutes', type: 'smallint' })
  defaultAppointmentDurationMinutes: number;

  // Las duraciones que la clínica ofrece al dar una cita, de menor a mayor.
  // Son atajos: una cita puede durar otra cosa. La de por defecto siempre es
  // una de ellas (ver settings/appointment-defaults.ts).
  @Column({
    name: 'appointment_duration_options',
    type: 'smallint',
    array: true,
    default: () => "'{15,30,45,60}'",
  })
  appointmentDurationOptions: number[];

  // Qué campos ve la clínica en sus consultas — ver
  // clinical-entries/consultation-template.ts. Solo lo cambia superadmin
  // (PlatformController); el resto de roles lo leen (SettingsController).
  @Column({ name: 'consultation_template', type: 'text', default: 'orl' })
  consultationTemplate: ConsultationTemplate;

  // Campos marcados por superadmin para esta clínica; NULL = los de su
  // plantilla (ver resolveFields en consultation-template.ts).
  @Column({
    name: 'consultation_fields',
    type: 'text',
    array: true,
    nullable: true,
  })
  consultationFields: string[] | null;

  // Clinic identity shown on exported PDFs (ficha de paciente, tratamiento)
  // — see PdfController/patient-record-pdf.util.ts. All optional: a clinic
  // that hasn't configured these yet still gets a PDF, just without a logo
  // or an address/phone line.
  // Short subtitle under the clinic name in the PDF letterhead (e.g.
  // "Otorrinolaringología — Cirugía de cara y cuello").
  @Column({ type: 'text', nullable: true })
  tagline: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'text', nullable: true })
  phone: string | null;

  // CIF, email, web y nº de registro sanitario para los PDF (migración
  // TenantClinicIdentity1740200000000). Opcionales: solo salen si están.
  @Column({ name: 'tax_id', type: 'text', nullable: true })
  taxId: string | null;

  @Column({ type: 'text', nullable: true })
  email: string | null;

  @Column({ type: 'text', nullable: true })
  website: string | null;

  @Column({ name: 'health_registry_number', type: 'text', nullable: true })
  healthRegistryNumber: string | null;

  // A data: URI (base64), not a file path — see the migration's comment for
  // why. Expected to be small (logo images, not photos); the upload
  // endpoint enforces a size cap before it ever reaches this column.
  @Column({ type: 'text', nullable: true })
  logo: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  // Device-lock opt-in (see TenantDeviceLock1736100000000) — restricts
  // this tenant's profesional-role users to computers that already carry
  // the device credential below. admin/recepcion are never affected,
  // regardless of this flag. Enforcement (AuthService.login,
  // JwtStrategy.validate) blocks whenever this is true: without a
  // deviceSecretHash no computer is authorized, until admin generates one.
  @Column({ name: 'device_lock_enabled', type: 'boolean', default: false })
  deviceLockEnabled: boolean;

  // Argon2 hash of the current device credential — never the raw value,
  // same reasoning as User.passwordHash. Regenerating replaces this (and
  // silently invalidates every previously installed device, by design —
  // that's how "revoke" works, there's no separate revoke-only action).
  @Column({ name: 'device_secret_hash', type: 'text', nullable: true })
  deviceSecretHash: string | null;

  // Comunidad autónoma de la clínica ("MD", "AN"…), de la que salen sus
  // festivos autonómicos. null: aún no se ha elegido (solo los nacionales).
  @Column({ name: 'holiday_region', type: 'text', nullable: true })
  holidayRegion: string | null;
}
