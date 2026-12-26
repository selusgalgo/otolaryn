import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Un tipo de cita del catálogo de la clínica, el mismo para la Agenda y para
// WhatsApp (ver la migración AppointmentTypes).
@Entity({ schema: 'iam', name: 'appointment_types' })
export class AppointmentType {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ type: 'text' })
  name: string;

  // La que se propone al elegirlo; en la Agenda se puede cambiar a mano.
  @Column({ name: 'duration_minutes', type: 'integer' })
  durationMinutes: number;

  // Quién lo atiende. Vacío: cualquiera que pase consulta.
  @Column({ name: 'practitioner_ids', type: 'uuid', array: true })
  practitionerIds: string[];

  // Se ofrece al reservar por WhatsApp.
  @Column({ type: 'boolean' })
  whatsapp: boolean;

  @Column({ type: 'integer' })
  position: number;

  // Quitado del catálogo: las citas que ya lo tienen lo siguen enseñando.
  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
