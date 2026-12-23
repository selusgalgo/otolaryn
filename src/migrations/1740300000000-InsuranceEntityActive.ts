import { MigrationInterface, QueryRunner } from 'typeorm';

// Aseguradoras activas o desactivadas, como ya tenían los antecedentes. Una
// aseguradora en uso no se borra: se desactiva, deja de ofrecerse en las
// fichas nuevas y se sigue viendo en las que ya la tienen. Todas las que hay
// quedan activas. Solo añade la columna; down() la quita.
export class InsuranceEntityActive1740300000000 implements MigrationInterface {
  name = 'InsuranceEntityActive1740300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.insurance_entities
        ADD COLUMN active boolean NOT NULL DEFAULT true
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.insurance_entities DROP COLUMN active
    `);
  }
}
