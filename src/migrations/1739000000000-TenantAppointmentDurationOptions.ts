import { MigrationInterface, QueryRunner } from 'typeorm';

// Las duraciones que cada clínica ofrece al dar una cita (los botones de la
// Agenda y de «Nueva cita»), hasta ahora fijas en la web. Que la duración por
// defecto sea una de ellas lo garantiza la API y no un CHECK: la versión
// anterior, que no conoce esta columna, tiene que poder seguir cambiando la
// duración por defecto mientras se despliega.
export class TenantAppointmentDurationOptions1739000000000 implements MigrationInterface {
  name = 'TenantAppointmentDurationOptions1739000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE iam.tenants
        ADD COLUMN appointment_duration_options smallint[] NOT NULL
        DEFAULT '{15,30,45,60}'
        CONSTRAINT tenants_appointment_duration_options_check CHECK (
          cardinality(appointment_duration_options) > 0
          AND 5 <= ALL (appointment_duration_options)
          AND 480 >= ALL (appointment_duration_options)
        )
    `);
    // Quien tenga otra por defecto (20 min) la encuentra también en su lista.
    await queryRunner.query(`
      UPDATE iam.tenants
      SET appointment_duration_options = ARRAY(
        SELECT minutes
        FROM unnest(
          appointment_duration_options || default_appointment_duration_minutes
        ) AS minutes
        ORDER BY minutes
      )
      WHERE default_appointment_duration_minutes <> ALL (appointment_duration_options)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE iam.tenants DROP COLUMN appointment_duration_options
    `);
  }
}
