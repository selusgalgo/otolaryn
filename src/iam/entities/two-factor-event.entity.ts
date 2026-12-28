import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type TwoFactorEventType =
  | 'enabled'
  | 'disabled'
  | 'reset'
  | 'recovery_code_used'
  | 'recovery_codes_renewed';

// Los nombres se copian para que el registro siga diciendo quién fue aunque
// se elimine su usuario.
@Entity({ schema: 'iam', name: 'two_factor_events' })
export class TwoFactorEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId: string | null;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ name: 'user_name' })
  userName: string;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  @Column({ name: 'actor_name' })
  actorName: string;

  @Column({ type: 'text' })
  event: TwoFactorEventType;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
