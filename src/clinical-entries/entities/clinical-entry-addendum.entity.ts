import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Adenda de una consulta cerrada (firmada o anterior a la firma): la única
// forma de cambiarla. Lleva autor, fecha y motivo, y no se modifica nunca (la
// BD solo deja insertar y leer). El nombre del autor se guarda en texto para
// que siga legible aunque se elimine el usuario. Ver ClinicalEntrySigning.
@Entity({ name: 'clinical_entry_addenda' })
export class ClinicalEntryAddendum {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id' })
  tenantId: string;

  @Column({ name: 'clinical_entry_id' })
  clinicalEntryId: string;

  @Column({ name: 'author_user_id', type: 'uuid', nullable: true })
  authorUserId: string | null;

  @Column({ name: 'author_name' })
  authorName: string;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'text' })
  content: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
