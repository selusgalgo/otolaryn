import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

// Ver la migración TwoFactor1740900000000.
@Entity({ schema: 'iam', name: 'user_two_factor' })
export class UserTwoFactor {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  // Cifrado con secret-box.util.
  @Column({ type: 'bytea' })
  secret: Buffer;

  // null: ha visto el QR pero aún no lo ha confirmado con un código.
  @Column({ name: 'enabled_at', type: 'timestamptz', nullable: true })
  enabledAt: Date | null;

  // bigint: pg lo devuelve como texto.
  @Column({ name: 'last_used_step', type: 'bigint', default: 0 })
  lastUsedStep: string;

  @Column({ name: 'recovery_code_hashes', type: 'text', array: true })
  recoveryCodeHashes: string[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
