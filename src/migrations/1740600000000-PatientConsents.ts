import { MigrationInterface, QueryRunner } from 'typeorm';

// Consentimientos y protección de datos.
//
// consent_templates: los textos de la clínica (los escribe o pega el
// administrador; Mederi no redacta textos legales). Cuatro tipos:
//   - 'informativa': cláusula informativa de protección de datos.
//   - 'comunicaciones': autorización para enviar comunicaciones.
//   - 'imagen': autorización de uso de imágenes.
//   - 'procedimiento': consentimiento informado de un procedimiento.
// Cambiar el título o el texto sube la versión; quitar un texto lo archiva
// (deja de ofrecerse, las firmas que ya tiene se conservan).
//
// patient_consents: cada firma recogida en la clínica, con una copia del
// título y el texto que se firmaron, su versión y su huella SHA-256, quién
// firma (el paciente o su representante), cómo (trazo a mano en la pantalla o
// nombre escrito con casilla de aceptación), quién la recoge y cuándo. Una
// firma no se modifica: la aplicación solo puede rellenar la revocación
// (privilegio de UPDATE por columnas). DELETE solo hace falta para restaurar
// una copia de seguridad de la clínica, que borra y vuelve a insertar todas
// sus tablas. Los nombres se guardan también en texto para que la firma siga
// legible aunque ese usuario se elimine.
//
// Las dos tablas son de la clínica: RLS forzada por app.tenant_id, como el
// resto de datos de pacientes. Nada de lo que ya existe cambia.
export class PatientConsents1740600000000 implements MigrationInterface {
  name = 'PatientConsents1740600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.consent_templates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        kind text NOT NULL CHECK (
          kind IN ('informativa', 'comunicaciones', 'imagen', 'procedimiento')
        ),
        title text NOT NULL CHECK (
          length(btrim(title)) BETWEEN 1 AND 120
        ),
        body text NOT NULL CHECK (
          length(btrim(body)) >= 1 AND length(body) <= 50000
        ),
        version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
        archived_at timestamptz NULL,
        updated_by_user_id uuid NULL REFERENCES iam.users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX consent_templates_tenant_kind_idx
        ON public.consent_templates (tenant_id, kind)
        WHERE archived_at IS NULL
    `);

    await queryRunner.query(`
      CREATE TABLE public.patient_consents (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        patient_id uuid NOT NULL
          REFERENCES public.patients(id) ON DELETE CASCADE,
        template_id uuid NULL
          REFERENCES public.consent_templates(id) ON DELETE SET NULL,
        kind text NOT NULL CHECK (
          kind IN ('informativa', 'comunicaciones', 'imagen', 'procedimiento')
        ),
        template_version integer NOT NULL CHECK (template_version >= 1),
        title text NOT NULL,
        body text NOT NULL,
        document_sha256 text NOT NULL CHECK (document_sha256 ~ '^[0-9a-f]{64}$'),
        -- Solo comunicaciones e imagen admiten «No acepta».
        accepted boolean NOT NULL DEFAULT true,
        signer_type text NOT NULL CHECK (
          signer_type IN ('paciente', 'representante')
        ),
        signer_name text NOT NULL CHECK (length(btrim(signer_name)) >= 1),
        representative_relation text NULL,
        signature_method text NOT NULL CHECK (
          signature_method IN ('trazo', 'nombre')
        ),
        -- PNG del trazo como data URL (data:image/png;base64,...).
        signature_png text NULL CHECK (
          signature_png IS NULL OR (
            signature_png LIKE 'data:image/png;base64,%'
            AND length(signature_png) <= 400000
          )
        ),
        typed_name text NULL,
        collected_by_user_id uuid NULL
          REFERENCES iam.users(id) ON DELETE SET NULL,
        collected_by_name text NOT NULL,
        signed_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz NULL,
        revoked_by_user_id uuid NULL
          REFERENCES iam.users(id) ON DELETE SET NULL,
        revoked_by_name text NULL,
        CONSTRAINT patient_consents_accepted_check CHECK (
          accepted OR kind IN ('comunicaciones', 'imagen')
        ),
        CONSTRAINT patient_consents_signature_check CHECK (
          (signature_method = 'trazo')
            = (signature_png IS NOT NULL AND typed_name IS NULL)
          AND (signature_method = 'nombre')
            = (typed_name IS NOT NULL AND signature_png IS NULL)
        ),
        CONSTRAINT patient_consents_representative_check CHECK (
          (signer_type = 'representante')
            = (representative_relation IS NOT NULL)
        ),
        CONSTRAINT patient_consents_revoked_check CHECK (
          (revoked_at IS NULL) = (revoked_by_name IS NULL)
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX patient_consents_patient_idx
        ON public.patient_consents (patient_id, signed_at DESC)
    `);

    for (const table of ['consent_templates', 'patient_consents']) {
      await queryRunner.query(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`,
      );
      await queryRunner.query(
        `ALTER TABLE public.${table} FORCE ROW LEVEL SECURITY`,
      );
      await queryRunner.query(`
        CREATE POLICY tenant_isolation ON public.${table}
          USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
          WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      `);
      // Las DEFAULT PRIVILEGES del rol dueño dan más de lo necesario: se
      // quitan y se da lo justo.
      await queryRunner.query(
        `REVOKE ALL ON public.${table} FROM otolaryn_app`,
      );
    }
    await queryRunner.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE
        ON public.consent_templates TO otolaryn_app
    `);
    await queryRunner.query(`
      GRANT SELECT, INSERT, DELETE ON public.patient_consents TO otolaryn_app
    `);
    await queryRunner.query(`
      GRANT UPDATE (revoked_at, revoked_by_user_id, revoked_by_name)
        ON public.patient_consents TO otolaryn_app
    `);
  }

  // Borra las dos tablas con todas las firmas y textos recogidos desde que se
  // ejecutó. Nada más depende de ellas.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.patient_consents`);
    await queryRunner.query(`DROP TABLE IF EXISTS public.consent_templates`);
  }
}
