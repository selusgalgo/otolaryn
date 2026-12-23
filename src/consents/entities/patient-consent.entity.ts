import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type {
  ConsentKind,
  SignatureMethod,
  SignerType,
} from '../consent-rules';

// Una firma recogida en la clínica, con la copia del texto firmado (ver
// PatientConsents1740600000000). No se modifica: solo se puede revocar.
@Entity({ name: 'patient_consents' })
export class PatientConsent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id' })
  tenantId: string;

  @Column({ name: 'patient_id' })
  patientId: string;

  @Column({ name: 'template_id', type: 'uuid', nullable: true })
  templateId: string | null;

  @Column({ type: 'text' })
  kind: ConsentKind;

  @Column({ name: 'template_version', type: 'int' })
  templateVersion: number;

  @Column({ type: 'text' })
  title: string;

  @Column({ type: 'text' })
  body: string;

  @Column({ name: 'document_sha256', type: 'text' })
  documentSha256: string;

  @Column({ type: 'boolean' })
  accepted: boolean;

  @Column({ name: 'signer_type', type: 'text' })
  signerType: SignerType;

  @Column({ name: 'signer_name', type: 'text' })
  signerName: string;

  @Column({ name: 'representative_relation', type: 'text', nullable: true })
  representativeRelation: string | null;

  @Column({ name: 'signature_method', type: 'text' })
  signatureMethod: SignatureMethod;

  @Column({ name: 'signature_png', type: 'text', nullable: true })
  signaturePng: string | null;

  @Column({ name: 'typed_name', type: 'text', nullable: true })
  typedName: string | null;

  @Column({ name: 'collected_by_user_id', type: 'uuid', nullable: true })
  collectedByUserId: string | null;

  @Column({ name: 'collected_by_name', type: 'text' })
  collectedByName: string;

  @Column({ name: 'signed_at', type: 'timestamptz' })
  signedAt: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({ name: 'revoked_by_user_id', type: 'uuid', nullable: true })
  revokedByUserId: string | null;

  @Column({ name: 'revoked_by_name', type: 'text', nullable: true })
  revokedByName: string | null;
}
