import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type HolidayScope = 'national' | 'regional' | 'local';

// Vacaciones, ausencias y festivos. Sin userId, de toda la clínica. Sin horas,
// días enteros; con ellas, ese tramo de cada día del periodo.
@Entity({ schema: 'iam', name: 'schedule_absences' })
@Index(['tenantId', 'endsOn'])
export class ScheduleAbsence {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  // Días de calendario de la clínica ("YYYY-MM-DD"), no instantes.
  @Column({ name: 'starts_on', type: 'date' })
  startsOn: string;

  @Column({ name: 'ends_on', type: 'date' })
  endsOn: string;

  @Column({ name: 'start_time', type: 'time', nullable: true })
  startTime: string | null;

  @Column({ name: 'end_time', type: 'time', nullable: true })
  endTime: string | null;

  // Solo lo ven los administradores: puede ser una baja médica. En un
  // festivo, su nombre ("Natividad del Señor"), que sí ve todo el mundo.
  @Column({ type: 'text', nullable: true })
  reason: string | null;

  // Festivo de toda la clínica, de un día: nacional y autonómico salen del
  // calendario oficial (ver holidays/spain-holidays.ts), local se añade a
  // mano. null: vacaciones, ausencias y cierres.
  @Column({ name: 'holiday_scope', type: 'text', nullable: true })
  holidayScope: HolidayScope | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
