import { MigrationInterface, QueryRunner } from 'typeorm';

// Asistente de configuración de una clínica nueva. Lo que se rellena en él son
// los datos de siempre; aquí solo se guarda lo que no se puede deducir:
// - setup_assistant_status: si se abre solo al entrar («pending»), si se dejó
//   para más tarde («later») o si se terminó («done»). NULL en las clínicas
//   que ya existían: no se les abre solo.
// - setup_steps_confirmed: los pasos que alguien ha revisado y guardado. Una
//   clínica nueva trae un horario de serie, y sin esto parecería revisado.
// Columnas nuevas: ninguna clínica cambia de comportamiento. iam no tiene RLS.
export class SetupAssistant1740800000000 implements MigrationInterface {
  name = 'SetupAssistant1740800000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE iam.tenants
      ADD COLUMN setup_assistant_status text
        CONSTRAINT tenants_setup_assistant_status_check
        CHECK (setup_assistant_status IN ('pending', 'later', 'done')),
      ADD COLUMN setup_steps_confirmed text[] NOT NULL DEFAULT '{}'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE iam.tenants
      DROP COLUMN setup_steps_confirmed,
      DROP COLUMN setup_assistant_status`);
  }
}
