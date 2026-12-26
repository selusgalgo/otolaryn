import { MigrationInterface, QueryRunner } from 'typeorm';

// «Urgencia fuera de horario»: una cita dada a propósito fuera del horario de
// quien atiende (o en una ausencia o un cierre), que la API no aceptaría de
// otro modo. Queda registrada como tal. Con DEFAULT false, ADD COLUMN no
// reescribe la tabla y todas las citas existentes quedan como normales.
export class AppointmentOutOfHoursUrgent1739800000000 implements MigrationInterface {
  name = 'AppointmentOutOfHoursUrgent1739800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.appointments
        ADD COLUMN out_of_hours_urgent boolean NOT NULL DEFAULT false
    `);
  }

  // Al revertir se pierde qué citas fueron urgencias; las citas siguen ahí.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.appointments DROP COLUMN out_of_hours_urgent
    `);
  }
}
