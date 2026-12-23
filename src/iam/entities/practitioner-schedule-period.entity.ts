import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Un turno por fechas: del primer al último día, ambos incluidos, el
// profesional sigue los tramos de PractitionerHour con este periodId en vez
// de su horario de siempre. Los de una misma persona no se solapan.
@Entity({ schema: 'iam', name: 'practitioner_schedule_periods' })
@Index(['tenantId', 'endsOn'])
export class PractitionerSchedulePeriod {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  // "YYYY-MM-DD"
  @Column({ name: 'starts_on', type: 'date' })
  startsOn: string;

  @Column({ name: 'ends_on', type: 'date' })
  endsOn: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
