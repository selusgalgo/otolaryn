import { MigrationInterface, QueryRunner } from 'typeorm';

// Puesta en marcha por hitos. Casi todo se calcula con los datos reales; aquí
// solo se guarda lo que no se puede calcular:
// - La revisión de antecedentes y de aseguradoras, que se marca a mano
//   (cuándo y quién).
// - Cuándo se completó por primera vez cada uno de los dos primeros hitos,
//   para saber que algo que ya estaba listo ha dejado de estarlo («Requiere
//   atención») y dejar de mostrarlo en Inicio una vez completados.
// Columnas nuevas y vacías: no cambia ninguna fila. iam no tiene RLS.
export class ClinicSetupMilestones1740500000000 implements MigrationInterface {
  name = 'ClinicSetupMilestones1740500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE iam.tenants
      ADD COLUMN antecedents_reviewed_at timestamptz,
      ADD COLUMN antecedents_reviewed_by uuid REFERENCES iam.users(id) ON DELETE SET NULL,
      ADD COLUMN insurers_reviewed_at timestamptz,
      ADD COLUMN insurers_reviewed_by uuid REFERENCES iam.users(id) ON DELETE SET NULL,
      ADD COLUMN agenda_ready_at timestamptz,
      ADD COLUMN consultation_ready_at timestamptz`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE iam.tenants
      DROP COLUMN consultation_ready_at,
      DROP COLUMN agenda_ready_at,
      DROP COLUMN insurers_reviewed_by,
      DROP COLUMN insurers_reviewed_at,
      DROP COLUMN antecedents_reviewed_by,
      DROP COLUMN antecedents_reviewed_at`);
  }
}
