import { MigrationInterface, QueryRunner } from 'typeorm';

// Historial de cambios de las consultas firmadas: cada vez que alguien edita
// una, se guarda quién, cuándo y qué campos cambiaron (antes y después). La
// historia clínica tiene que ser trazable, y antes una edición no dejaba
// rastro. La aplicación puede insertar y leer, pero no modificar filas
// (sin UPDATE): el historial no se reescribe. DELETE solo hace falta para
// restaurar una copia de seguridad de la clínica, que borra y vuelve a insertar
// todas sus tablas. El nombre de quien editó se guarda también en texto para
// que el historial siga legible aunque ese usuario se elimine.
export class ClinicalEntryRevisions1738900000000 implements MigrationInterface {
  name = 'ClinicalEntryRevisions1738900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.clinical_entry_revisions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        clinical_entry_id uuid NOT NULL
          REFERENCES public.clinical_entries(id) ON DELETE CASCADE,
        edited_by_user_id uuid REFERENCES iam.users(id) ON DELETE SET NULL,
        edited_by_name text NOT NULL,
        changes jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX clinical_entry_revisions_entry_idx
        ON public.clinical_entry_revisions (clinical_entry_id, created_at)
    `);
    await queryRunner.query(
      `ALTER TABLE public.clinical_entry_revisions ENABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE public.clinical_entry_revisions FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON public.clinical_entry_revisions
        USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
        WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
    `);
    // Las DEFAULT PRIVILEGES del rol dueño dan también UPDATE: se quita.
    await queryRunner.query(`
      REVOKE ALL ON public.clinical_entry_revisions FROM otolaryn_app
    `);
    await queryRunner.query(`
      GRANT SELECT, INSERT, DELETE
        ON public.clinical_entry_revisions TO otolaryn_app
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS public.clinical_entry_revisions`,
    );
  }
}
