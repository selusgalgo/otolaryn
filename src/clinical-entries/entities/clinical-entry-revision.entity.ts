import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type ClinicalEntryChanges = Record<
  string,
  { before: string | null; after: string | null }
>;

// Una edición de una consulta firmada (ver la migración
// ClinicalEntryRevisions). Solo se insertan; nunca se modifican.
@Entity({ name: 'clinical_entry_revisions' })
export class ClinicalEntryRevision {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id' })
  tenantId: string;

  @Column({ name: 'clinical_entry_id' })
  clinicalEntryId: string;

  @Column({ name: 'edited_by_user_id', type: 'uuid', nullable: true })
  editedByUserId: string | null;

  @Column({ name: 'edited_by_name' })
  editedByName: string;

  @Column({ type: 'jsonb' })
  changes: ClinicalEntryChanges;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
