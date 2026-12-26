import { MigrationInterface, QueryRunner } from 'typeorm';

// Turnos por fechas: un profesional puede tener una semana distinta durante
// un periodo (p. ej. «de mañanas en enero, de tardes en febrero»).
//
// - practitioner_schedule_periods: el periodo, con sus dos días incluidos. Los
//   de una misma persona no se pueden solapar.
// - practitioner_hours.period_id: los tramos de ese periodo, con la misma forma
//   que el horario de siempre. Sin period_id, el horario de siempre, como hasta
//   ahora: las filas que ya existen no cambian.
//
// Un día que cae en un periodo usa sus tramos (y si ese día de la semana no
// tiene ninguno, no pasa consulta); el resto, el horario de siempre o, sin él,
// el de la clínica.
//
// Para revertir: down borra los periodos y sus tramos; el horario de siempre y
// las ausencias quedan como estaban.
export class PractitionerSchedulePeriods1740100000000 implements MigrationInterface {
  name = 'PractitionerSchedulePeriods1740100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE iam.practitioner_schedule_periods (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES iam.users(id) ON DELETE CASCADE,
        starts_on date NOT NULL,
        ends_on date NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (ends_on >= starts_on),
        CONSTRAINT practitioner_schedule_periods_no_overlap EXCLUDE USING gist (
          tenant_id WITH =,
          user_id WITH =,
          daterange(starts_on, ends_on, '[]') WITH &&
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX practitioner_schedule_periods_tenant_ends_on_idx
        ON iam.practitioner_schedule_periods (tenant_id, ends_on)
    `);
    await queryRunner.query(`
      CREATE INDEX practitioner_schedule_periods_user_idx
        ON iam.practitioner_schedule_periods (user_id)
    `);
    await queryRunner.query(`
      ALTER TABLE iam.practitioner_hours
        ADD COLUMN period_id uuid
          REFERENCES iam.practitioner_schedule_periods(id) ON DELETE CASCADE
    `);
    await queryRunner.query(`
      CREATE INDEX practitioner_hours_period_idx
        ON iam.practitioner_hours (period_id)
    `);
    await queryRunner.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE
        ON iam.practitioner_schedule_periods TO otolaryn_app
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM iam.practitioner_hours WHERE period_id IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE iam.practitioner_hours DROP COLUMN period_id`,
    );
    await queryRunner.query(`DROP TABLE iam.practitioner_schedule_periods`);
  }
}
