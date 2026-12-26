import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ClinicalEntryStatus } from '../clinical-entry-draft.util';

// admin/profesional can edit an entry in place (ClinicalEntriesService.
// update, e.g. to fix a typo) and admin can remove one outright
// (ClinicalEntriesService.softDelete) — same soft-delete pattern as
// Patient.deletedAt.
@Entity({ name: 'clinical_entries' })
export class ClinicalEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id' })
  tenantId: string;

  @Column({ name: 'patient_id' })
  patientId: string;

  // Quién la escribió (la sesión con la que se creó). No es necesariamente el
  // profesional responsable: ver practitionerUserId.
  @Column({ name: 'author_user_id' })
  authorUserId: string;

  // Profesional responsable: siempre alguien que pasa consulta (ver
  // passesConsultation). Solo un borrador puede no tenerlo todavía. Ver la
  // migración ClinicalEntryPractitioner.
  @Column({ name: 'practitioner_user_id', type: 'uuid', nullable: true })
  practitionerUserId: string | null;

  @Column({ name: 'visit_date', type: 'timestamptz' })
  visitDate: Date;

  @Column({ name: 'chief_complaint' })
  chiefComplaint: string;

  @Column({ name: 'examination_findings', type: 'text', nullable: true })
  examinationFindings: string | null;

  @Column({ type: 'text', nullable: true })
  diagnosis: string | null;

  @Column({ type: 'text', nullable: true })
  treatment: string | null;

  @Column({ name: 'follow_up_notes', type: 'text', nullable: true })
  followUpNotes: string | null;

  // Campos de la plantilla de cirugía (ConsultationTemplates1738200000000).
  // evolution/report son rich text, igual que examinationFindings/treatment;
  // report es además lo que imprime el PDF de Informe.
  @Column({ type: 'text', nullable: true })
  evolution: string | null;

  @Column({ type: 'text', nullable: true })
  report: string | null;

  @Column({ name: 'referring_doctor', type: 'text', nullable: true })
  referringDoctor: string | null;

  // A patient's insurer can change between visits — this is the entry's
  // own ENTIDAD from the legacy consultas.xls, independent of whichever
  // insurer is currently set on the patient record.
  @Column({ name: 'insurance_entity_id', type: 'uuid', nullable: true })
  insuranceEntityId: string | null;

  // 1-based row index within consultas.xls for entries created by the
  // historical data migration — not NUMHISTORIA (see migration comment).
  // null for entries created normally through the app.
  @Column({ name: 'legacy_id', type: 'text', nullable: true })
  legacyId: string | null;

  // 'borrador', 'firmada' o 'historica' (ver ClinicalEntryStatus). El CHECK de
  // BD mantiene draftUpdatedAt no nulo si y solo si es borrador, y signedAt y
  // signedByUserId (= practitionerUserId) si y solo si está firmada. Por
  // defecto 'historica': lo que no pasa por la firma nunca sale «firmado».
  @Column({ type: 'text', default: 'historica' })
  status: ClinicalEntryStatus;

  // Fecha y hora de la firma y quién firmó (siempre su responsable).
  @Column({ name: 'signed_at', type: 'timestamptz', nullable: true })
  signedAt: Date | null;

  @Column({ name: 'signed_by_user_id', type: 'uuid', nullable: true })
  signedByUserId: string | null;

  // La cita de la que sale la consulta, si sale de una («Iniciar consulta»).
  @Column({ name: 'appointment_id', type: 'uuid', nullable: true })
  appointmentId: string | null;

  @Column({ name: 'draft_updated_at', type: 'timestamptz', nullable: true })
  draftUpdatedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;
}
