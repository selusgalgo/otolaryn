import { MigrationInterface, QueryRunner } from 'typeorm';

// Festivos. Se guardan como cierres de toda la clínica (iam.schedule_absences
// sin user_id, de un día) para que bloqueen las citas igual que hoy un cierre:
// en la API, en la Agenda y en el SQL de WhatsApp.
// - iam.tenants.holiday_region: comunidad autónoma ("MD", "AN"…), de la que
//   salen los autonómicos al elegirla en Configuración.
// - iam.schedule_absences.holiday_scope: national | regional | local; null
//   en vacaciones, ausencias y cierres.
// Precarga, en cada clínica, los festivos nacionales (los comunes a todas las
// comunidades en el BOE) desde el día en que se ejecuta, salvo donde ya haya
// un cierre de toda la clínica ese día. Los autonómicos se cargan al elegir la
// comunidad. iam no tiene RLS: no hace falta set_config.
const NATIONAL = `
  VALUES
    -- BOE-A-2025-21667, fiestas laborales de 2026.
    ('2026-01-01', 'Año Nuevo'),
    ('2026-01-06', 'Epifanía del Señor'),
    ('2026-04-03', 'Viernes Santo'),
    ('2026-05-01', 'Fiesta del Trabajo'),
    ('2026-08-15', 'Asunción de la Virgen'),
    ('2026-10-12', 'Fiesta Nacional de España'),
    ('2026-12-08', 'Inmaculada Concepción'),
    ('2026-12-25', 'Natividad del Señor'),
    -- BOE-A-2026-21254, fiestas laborales de 2027.
    ('2027-01-01', 'Año Nuevo'),
    ('2027-01-06', 'Epifanía del Señor'),
    ('2027-03-26', 'Viernes Santo'),
    ('2027-05-01', 'Fiesta del Trabajo'),
    ('2027-10-12', 'Fiesta Nacional de España'),
    ('2027-11-01', 'Todos los Santos'),
    ('2027-12-06', 'Día de la Constitución Española'),
    ('2027-12-08', 'Inmaculada Concepción'),
    ('2027-12-25', 'Natividad del Señor')
`;

export class Holidays1739900000000 implements MigrationInterface {
  name = 'Holidays1739900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE iam.tenants ADD COLUMN holiday_region text
    `);
    await queryRunner.query(`
      ALTER TABLE iam.schedule_absences
        ADD COLUMN holiday_scope text
          CHECK (holiday_scope IN ('national', 'regional', 'local')),
        -- Un festivo es de toda la clínica y de un día entero.
        ADD CONSTRAINT schedule_absences_holiday_shape CHECK (
          holiday_scope IS NULL OR (
            user_id IS NULL AND starts_on = ends_on AND start_time IS NULL
          )
        )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX schedule_absences_holiday_day_uidx
        ON iam.schedule_absences (tenant_id, starts_on)
        WHERE holiday_scope IS NOT NULL
    `);
    await queryRunner.query(`
      INSERT INTO iam.schedule_absences
        (tenant_id, user_id, starts_on, ends_on, reason, holiday_scope)
      SELECT t.id, NULL, h.day::date, h.day::date, h.name, 'national'
      FROM iam.tenants t
      CROSS JOIN (${NATIONAL}) AS h(day, name)
      WHERE h.day::date >= (now() AT TIME ZONE 'Europe/Madrid')::date
        AND NOT EXISTS (
          SELECT 1 FROM iam.schedule_absences a
          WHERE a.tenant_id = t.id AND a.user_id IS NULL
            AND a.start_time IS NULL
            AND h.day::date BETWEEN a.starts_on AND a.ends_on
        )
    `);
  }

  // Quita todos los festivos (también los locales añadidos a mano y los
  // autonómicos cargados) y las dos columnas. Las vacaciones, ausencias y
  // cierres no se tocan, ni ninguna cita.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM iam.schedule_absences WHERE holiday_scope IS NOT NULL
    `);
    await queryRunner.query(`
      DROP INDEX iam.schedule_absences_holiday_day_uidx
    `);
    await queryRunner.query(`
      ALTER TABLE iam.schedule_absences
        DROP CONSTRAINT schedule_absences_holiday_shape,
        DROP COLUMN holiday_scope
    `);
    await queryRunner.query(`
      ALTER TABLE iam.tenants DROP COLUMN holiday_region
    `);
  }
}
