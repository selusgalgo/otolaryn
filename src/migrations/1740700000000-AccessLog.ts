import { MigrationInterface, QueryRunner } from 'typeorm';

// Registro de accesos a datos de pacientes: quién abrió cada ficha y cada
// consulta, y quién descargó o imprimió un PDF, con fecha y hora. Solo lo
// consulta el administrador de la clínica.
//
// - action: 'ficha' (la ficha o los datos del paciente), 'consulta' (una
//   consulta concreta, clinical_entry_id) o 'pdf' (detail: 'ficha',
//   'tratamiento', 'informe' o 'consentimiento').
// - Quién accedió se guarda también en texto (nombre y rol de ese momento):
//   el registro tiene que seguir legible aunque el usuario cambie de nombre o
//   se elimine. Sin claves ajenas a usuarios, pacientes ni consultas por lo
//   mismo, y para que restaurar una copia de seguridad (que borra y vuelve a
//   insertar las tablas de la clínica) no lo toque: el registro se conserva al
//   restaurar (PRESERVED_ON_RESTORE en BackupsService).
// - Nadie lo modifica ni lo borra desde la aplicación: el rol de la
//   aplicación solo tiene SELECT e INSERT. Se guarda 5 años; lo más antiguo lo
//   borra purge_expired_access_log(), la única vía de borrado, que no admite
//   otro criterio que la antigüedad.
export class AccessLog1740700000000 implements MigrationInterface {
  name = 'AccessLog1740700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.access_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        occurred_at timestamptz NOT NULL DEFAULT now(),
        user_id uuid NOT NULL,
        user_name text NOT NULL,
        user_role text NOT NULL,
        patient_id uuid NOT NULL,
        clinical_entry_id uuid NULL,
        action text NOT NULL CHECK (action IN ('ficha', 'consulta', 'pdf')),
        detail text NULL CHECK (
          detail IS NULL
          OR detail IN ('ficha', 'tratamiento', 'informe', 'consentimiento')
        ),
        -- Una ficha no lleva consulta ni detalle; una consulta, su consulta;
        -- un PDF, cuál, y su consulta solo si es de una (tratamiento o
        -- informe).
        CONSTRAINT access_log_shape_check CHECK (
          CASE action
            WHEN 'ficha' THEN clinical_entry_id IS NULL AND detail IS NULL
            WHEN 'consulta' THEN clinical_entry_id IS NOT NULL AND detail IS NULL
            ELSE detail IS NOT NULL
              AND (clinical_entry_id IS NOT NULL)
                = (detail IN ('tratamiento', 'informe'))
          END
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX access_log_patient_idx
        ON public.access_log (tenant_id, patient_id, occurred_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX access_log_user_idx
        ON public.access_log (tenant_id, user_id, occurred_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX access_log_occurred_idx
        ON public.access_log (tenant_id, occurred_at DESC)
    `);
    await queryRunner.query(
      `ALTER TABLE public.access_log ENABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE public.access_log FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON public.access_log
        USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
        WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
    `);
    await queryRunner.query(
      `REVOKE ALL ON public.access_log FROM otolaryn_app`,
    );
    await queryRunner.query(
      `GRANT SELECT, INSERT ON public.access_log TO otolaryn_app`,
    );

    // Borra lo que tiene más de 5 años, de la clínica de la transacción
    // (app.tenant_id: la RLS se aplica también al dueño de la tabla). Corre
    // con los privilegios de su dueño para que la aplicación pueda purgar sin
    // tener DELETE sobre la tabla.
    await queryRunner.query(`
      CREATE FUNCTION public.purge_expired_access_log() RETURNS integer
        LANGUAGE sql
        SECURITY DEFINER
        SET search_path = pg_catalog, public
      AS $$
        WITH purged AS (
          DELETE FROM public.access_log
          WHERE occurred_at < now() - interval '5 years'
          RETURNING 1
        )
        SELECT count(*)::integer FROM purged
      $$
    `);
    await queryRunner.query(
      `REVOKE ALL ON FUNCTION public.purge_expired_access_log() FROM PUBLIC`,
    );
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.purge_expired_access_log() TO otolaryn_app`,
    );
  }

  // Borra el registro con todo lo apuntado desde que se ejecutó.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS public.purge_expired_access_log()`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS public.access_log`);
  }
}
