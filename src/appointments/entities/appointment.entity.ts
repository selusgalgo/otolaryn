import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'arrived'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'no_show';

// Citas que siguen pendientes de acudir: es lo que WhatsApp trata como
// "tu cita" para consultarla, cambiarla, cancelarla o recordarla.
export const PENDING_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'scheduled',
  'confirmed',
];

// Citas aún sin cerrar: pendientes o con el paciente ya en la clínica. Una
// cita pasada en uno de estos estados se quedó sin completar ni marcar como
// no presentada.
export const OPEN_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  ...PENDING_APPOINTMENT_STATUSES,
  'arrived',
  'in_consultation',
];

@Entity({ name: 'appointments' })
export class Appointment {
  @Column({ name: 'booking_source', type: 'text', default: 'unknown' })
  bookingSource: 'unknown' | 'manual' | 'whatsapp';

  // Dada a propósito fuera del horario de quien atiende (urgencia).
  @Column({ name: 'out_of_hours_urgent', type: 'boolean', default: false })
  outOfHoursUrgent: boolean;

  // Del catálogo de tipos de cita (iam.appointment_types). Puede estar ya
  // fuera del catálogo: la cita lo conserva.
  @Column({ name: 'appointment_type_id', type: 'uuid', nullable: true })
  appointmentTypeId: string | null;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id' })
  tenantId: string;

  @Column({ name: 'patient_id' })
  patientId: string;

  @Column({ name: 'practitioner_id', type: 'uuid', nullable: true })
  practitionerId: string | null;

  @Column({ name: 'scheduled_at', type: 'timestamptz' })
  scheduledAt: Date;

  @Column({ name: 'duration_minutes' })
  durationMinutes: number;

  @Column()
  status: AppointmentStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  // Hashes are internal integration metadata, never returned in API payloads.
  @Column({
    name: 'idempotency_key_hash',
    type: 'text',
    nullable: true,
    select: false,
  })
  idempotencyKeyHash: string | null;

  @Column({
    name: 'idempotency_request_hash',
    type: 'text',
    nullable: true,
    select: false,
  })
  idempotencyRequestHash: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;
}
