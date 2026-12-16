import { MigrationInterface, QueryRunner } from 'typeorm';

// Horario propio de cada profesional y ausencias (vacaciones, bajas, festivos).
//
// Las dos tablas son opcionales: sin filas, todo sigue funcionando con el
// horario de la clínica (iam.clinic_hours), como hasta ahora.
//
// - practitioner_hours: la semana de quien tiene horario propio, con la misma
//   forma que clinic_hours. Tener alguna fila es lo que significa «tiene
//   horario propio»: un día sin filas es entonces un día que no pasa consulta.
// - schedule_absences: de un profesional o, sin user_id, de toda la clínica.
//   Por días enteros o, con horas, ese tramo de cada día del periodo.
export class PractitionerSchedules1739300000000 implements MigrationInterface {
  name = 'PractitionerSchedules1739300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE iam.practitioner_hours (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES iam.users(id) ON DELETE CASCADE,
        weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0=Monday
        start_time time NOT NULL,
        end_time time NOT NULL,
        CHECK (end_time > start_time)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX practitioner_hours_tenant_user_idx
        ON iam.practitioner_hours (tenant_id, user_id)
    `);
    await queryRunner.query(`
      CREATE INDEX practitioner_hours_user_idx
        ON iam.practitioner_hours (user_id)
    `);

    await queryRunner.query(`
      CREATE TABLE iam.schedule_absences (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        user_id uuid REFERENCES iam.users(id) ON DELETE CASCADE,
        starts_on date NOT NULL,
        ends_on date NOT NULL,
        start_time time,
        end_time time,
        reason text,
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (ends_on >= starts_on),
        CHECK ((start_time IS NULL) = (end_time IS NULL)),
        CHECK (end_time > start_time)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX schedule_absences_tenant_ends_on_idx
        ON iam.schedule_absences (tenant_id, ends_on)
    `);
    await queryRunner.query(`
      CREATE INDEX schedule_absences_user_idx
        ON iam.schedule_absences (user_id)
    `);

    await queryRunner.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE
        ON iam.practitioner_hours, iam.schedule_absences TO otolaryn_app
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE iam.schedule_absences`);
    await queryRunner.query(`DROP TABLE iam.practitioner_hours`);
  }
}
