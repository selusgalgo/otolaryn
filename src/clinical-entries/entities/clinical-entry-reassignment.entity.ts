import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Un administrador cambió el profesional responsable de una consulta sin
// firmar: quién, cuándo, por qué, de quién y a quién. Solo se inserta. Ver
// ClinicalEntrySigning.
@Entity({ name: 'clinical_entry_reassignments' })
export class ClinicalEntryReassignment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id' })
  tenantId: string;

  @Column({ name: 'clinical_entry_id' })
  clinicalEntryId: string;

  @Column({ name: 'from_practitioner_user_id', type: 'uuid', nullable: true })
  fromPractitionerUserId: string | null;

  @Column({ name: 'to_practitioner_user_id', type: 'uuid', nullable: true })
  toPractitionerUserId: string | null;

  @Column({ name: 'by_user_id', type: 'uuid', nullable: true })
  byUserId: string | null;

  @Column({ name: 'by_name' })
  byName: string;

  @Column({ type: 'text' })
  reason: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
