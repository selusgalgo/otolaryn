import { MigrationInterface, QueryRunner } from 'typeorm';

// Estados «Ha llegado» (arrived) y «En consulta» (in_consultation): el
// paciente está en la clínica. Ocupan su hueco como cualquier cita no
// cancelada, así que el constraint de solape (appointments_no_double_booking,
// que solo excluye 'cancelled') no cambia. Solo se amplía el CHECK de status,
// igual que en AppointmentConfirmedStatus. No toca ninguna fila.
const dropStatusCheck = `
  ALTER TABLE public.appointments DROP CONSTRAINT appointments_status_check
`;

export class AppointmentArrivalStatuses1739700000000 implements MigrationInterface {
  name = 'AppointmentArrivalStatuses1739700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(dropStatusCheck);
    await queryRunner.query(`
      ALTER TABLE public.appointments
        ADD CONSTRAINT appointments_status_check
        CHECK (status IN ('scheduled', 'confirmed', 'arrived', 'in_consultation',
                          'completed', 'cancelled', 'no_show'))
    `);
  }

  // Las citas en esos dos estados vuelven a «Programada»: siguen activas y
  // ocupando su hueco, y quedan como «sin cerrar» si ya pasaron. appointments
  // tiene FORCE ROW LEVEL SECURITY, así que el UPDATE va tenant a tenant con
  // set_config, como en AppointmentConfirmedStatus.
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
          WHERE tenant_id = $1 AND status IN ('arrived', 'in_consultation')`,
        [tenant.id],
      );
    }
    await queryRunner.query(dropStatusCheck);
    await queryRunner.query(`
      ALTER TABLE public.appointments
        ADD CONSTRAINT appointments_status_check
        CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show'))
    `);
  }
}
