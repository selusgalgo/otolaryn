import { MigrationInterface, QueryRunner } from 'typeorm';

// Estado de cita "confirmed": la clínica ha confirmado con el paciente que
// vendrá. El CHECK de status se creó sin nombre en AppointmentsAgenda y
// Postgres lo llamó appointments_status_check. El constraint de solape
// (appointments_no_double_booking) solo excluye 'cancelled', no hay que tocarlo.
const dropStatusCheck = `
  ALTER TABLE public.appointments DROP CONSTRAINT appointments_status_check
`;

export class AppointmentConfirmedStatus1738900000000 implements MigrationInterface {
  name = 'AppointmentConfirmedStatus1738900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(dropStatusCheck);
    await queryRunner.query(`
      ALTER TABLE public.appointments
        ADD CONSTRAINT appointments_status_check
        CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show'))
    `);
  }

  // Las citas confirmadas vuelven a programadas (siguen activas y ocupando
  // hueco). appointments tiene FORCE ROW LEVEL SECURITY, así que el UPDATE
  // se hace tenant a tenant con set_config, como en PatientAllergiesMedications.
  public async down(queryRunner: QueryRunner): Promise<void> {
    const tenants = (await queryRunner.query(`SELECT id FROM iam.tenants`)) as {
      id: string;
    }[];
    for (const tenant of tenants) {
      await queryRunner.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await queryRunner.query(
        `UPDATE public.appointments SET status = 'scheduled'
          WHERE tenant_id = $1 AND status = 'confirmed'`,
        [tenant.id],
      );
    }
    await queryRunner.query(dropStatusCheck);
    await queryRunner.query(`
      ALTER TABLE public.appointments
        ADD CONSTRAINT appointments_status_check
        CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show'))
    `);
  }
}
