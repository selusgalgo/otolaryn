import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Un tramo del horario propio de un profesional, con la misma forma que
// ClinicHour. Quien no tiene ninguna fila sigue el horario de la clínica.
@Entity({ schema: 'iam', name: 'practitioner_hours' })
@Index(['tenantId', 'userId'])
export class PractitionerHour {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ type: 'smallint' })
  weekday: number;

  @Column({ name: 'start_time', type: 'time' })
  startTime: string;

  @Column({ name: 'end_time', type: 'time' })
  endTime: string;
}
