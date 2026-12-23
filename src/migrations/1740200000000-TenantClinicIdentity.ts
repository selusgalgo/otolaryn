import { MigrationInterface, QueryRunner } from 'typeorm';

// Datos de la clínica para los PDF: CIF, email, web y número de registro
// sanitario. Todos opcionales: los PDF los muestran solo si están rellenos.
// iam.tenants no tiene RLS. Solo añade columnas vacías; down() las quita.
export class TenantClinicIdentity1740200000000 implements MigrationInterface {
  name = 'TenantClinicIdentity1740200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE iam.tenants
        ADD COLUMN tax_id text,
        ADD COLUMN email text,
        ADD COLUMN website text,
        ADD COLUMN health_registry_number text
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE iam.tenants
        DROP COLUMN health_registry_number,
        DROP COLUMN website,
        DROP COLUMN email,
        DROP COLUMN tax_id
    `);
  }
}
