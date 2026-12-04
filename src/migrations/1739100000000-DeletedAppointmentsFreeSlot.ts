import { MigrationInterface, QueryRunner } from 'typeorm';

// Una cita eliminada conserva su fila (deleted_at), así que seguía ocupando su
// hora: la agenda la enseñaba libre y al darla respondía que estaba ocupada.
const replaceConstraint = (where: string) => `
  ALTER TABLE public.appointments
    DROP CONSTRAINT appointments_no_double_booking,
    ADD CONSTRAINT appointments_no_double_booking
    EXCLUDE USING gist (
      practitioner_id WITH =,
      appointment_time_range(scheduled_at, duration_minutes) WITH &&
    )
    WHERE (${where})
`;

export class DeletedAppointmentsFreeSlot1739100000000 implements MigrationInterface {
  name = 'DeletedAppointmentsFreeSlot1739100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      replaceConstraint(
        `practitioner_id IS NOT NULL AND status <> 'cancelled' AND deleted_at IS NULL`,
      ),
    );
  }

  // Falla si ya se ha dado otra vez la hora de una cita eliminada: antes hay
  // que pasar esas citas eliminadas a 'cancelled'.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      replaceConstraint(
        `practitioner_id IS NOT NULL AND status <> 'cancelled'`,
      ),
    );
  }
}
