import { MigrationInterface, QueryRunner } from 'typeorm';

// Fase 2: cita, consulta y firma.
//
// Hasta aquí 'firmada' solo quería decir «guardada»: se podía editar y un
// administrador la podía borrar. Desde aquí:
//   - 'firmada': firmada de verdad por su profesional responsable, con fecha y
//     hora (signed_at) y firmante (signed_by_user_id = practitioner_user_id).
//     No se edita, no se reasigna ni se elimina: los cambios van en adendas.
//   - 'historica': las consultas que ya existían (creadas en la app o
//     importadas), «Anterior a la firma». Igual de cerradas que una firmada,
//     pero sin firmante: no se inventa ninguna firma (decisión de la clínica).
//     También es el valor por defecto, para que el importador de consultas
//     antiguas nunca cree consultas «firmadas».
//   - 'borrador': como hasta ahora.
//
// appointment_id: la cita de la que sale la consulta (opcional). Una cita solo
// tiene una consulta viva (índice único parcial).
//
// clinical_entry_addenda: los cambios a una consulta cerrada, con autor, fecha
// y motivo. clinical_entry_reassignments: cuando un administrador cambia el
// responsable de un borrador, quién, cuándo y por qué. Las dos solo admiten
// INSERT y SELECT para la aplicación (y DELETE para restaurar copias), como el
// historial de cambios: no se reescriben.
//
// clinical_entries tiene FORCE ROW LEVEL SECURITY: el cambio de estado se hace
// clínica a clínica con set_config, como en las migraciones anteriores.
export class ClinicalEntrySigning1739600000000 implements MigrationInterface {
  name = 'ClinicalEntrySigning1739600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.clinical_entries
        DROP CONSTRAINT clinical_entries_status_check,
        ADD CONSTRAINT clinical_entries_status_check
          CHECK (status IN ('borrador', 'firmada', 'historica')),
        ALTER COLUMN status SET DEFAULT 'historica',
        ADD COLUMN signed_at timestamptz NULL,
        ADD COLUMN signed_by_user_id uuid NULL REFERENCES iam.users(id),
        ADD COLUMN appointment_id uuid NULL
          REFERENCES public.appointments(id) ON DELETE SET NULL
    `);

    const tenants = (await queryRunner.query(`SELECT id FROM iam.tenants`)) as {
      id: string;
    }[];
    for (const tenant of tenants) {
      await queryRunner.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await queryRunner.query(
        `UPDATE public.clinical_entries
            SET status = 'historica'
          WHERE tenant_id = $1 AND status = 'firmada'`,
        [tenant.id],
      );
    }

    // Firmada <=> tiene fecha de firma y firmante, y el firmante es su
    // responsable.
    await queryRunner.query(`
      ALTER TABLE public.clinical_entries
        ADD CONSTRAINT clinical_entries_signed_check CHECK (
          (status = 'firmada') = (signed_at IS NOT NULL)
          AND (status <> 'firmada'
               OR signed_by_user_id IS NOT DISTINCT FROM practitioner_user_id)
          AND (status <> 'firmada' OR signed_by_user_id IS NOT NULL)
        )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX clinical_entries_appointment_uidx
        ON public.clinical_entries (appointment_id)
        WHERE appointment_id IS NOT NULL AND deleted_at IS NULL
    `);

    await queryRunner.query(`
      CREATE TABLE public.clinical_entry_addenda (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        clinical_entry_id uuid NOT NULL
          REFERENCES public.clinical_entries(id) ON DELETE CASCADE,
        author_user_id uuid REFERENCES iam.users(id) ON DELETE SET NULL,
        author_name text NOT NULL,
        reason text NOT NULL CHECK (btrim(reason) <> ''),
        content text NOT NULL CHECK (btrim(content) <> ''),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX clinical_entry_addenda_entry_idx
        ON public.clinical_entry_addenda (clinical_entry_id, created_at)
    `);

    await queryRunner.query(`
      CREATE TABLE public.clinical_entry_reassignments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        clinical_entry_id uuid NOT NULL
          REFERENCES public.clinical_entries(id) ON DELETE CASCADE,
        from_practitioner_user_id uuid
          REFERENCES iam.users(id) ON DELETE SET NULL,
        to_practitioner_user_id uuid
          REFERENCES iam.users(id) ON DELETE SET NULL,
        by_user_id uuid REFERENCES iam.users(id) ON DELETE SET NULL,
        by_name text NOT NULL,
        reason text NOT NULL CHECK (btrim(reason) <> ''),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX clinical_entry_reassignments_entry_idx
        ON public.clinical_entry_reassignments (clinical_entry_id, created_at)
    `);

    for (const table of [
      'clinical_entry_addenda',
      'clinical_entry_reassignments',
    ]) {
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
      // Las DEFAULT PRIVILEGES del rol dueño dan también UPDATE: se quita.
      await queryRunner.query(
        `REVOKE ALL ON public.${table} FROM otolaryn_app`,
      );
      await queryRunner.query(
        `GRANT SELECT, INSERT, DELETE ON public.${table} TO otolaryn_app`,
      );
    }
  }

  // Revertir deja todo como antes: las 'historica' y las 'firmada' vuelven a
  // ser 'firmada' (= guardada) y se quitan columnas y tablas. Se pierden las
  // adendas, las reasignaciones, la fecha y el firmante de las firmas hechas
  // después del despliegue y el vínculo consulta-cita. El contenido de las
  // consultas no se toca.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS public.clinical_entry_reassignments`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS public.clinical_entry_addenda`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS public.clinical_entries_appointment_uidx`,
    );
    await queryRunner.query(`
      ALTER TABLE public.clinical_entries
        DROP CONSTRAINT IF EXISTS clinical_entries_signed_check,
        DROP CONSTRAINT IF EXISTS clinical_entries_status_check
    `);

    const tenants = (await queryRunner.query(`SELECT id FROM iam.tenants`)) as {
      id: string;
    }[];
    for (const tenant of tenants) {
      await queryRunner.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await queryRunner.query(
        `UPDATE public.clinical_entries
            SET status = 'firmada'
          WHERE tenant_id = $1 AND status = 'historica'`,
        [tenant.id],
      );
    }

    await queryRunner.query(`
      ALTER TABLE public.clinical_entries
        DROP COLUMN IF EXISTS appointment_id,
        DROP COLUMN IF EXISTS signed_by_user_id,
        DROP COLUMN IF EXISTS signed_at,
        ALTER COLUMN status SET DEFAULT 'firmada',
        ADD CONSTRAINT clinical_entries_status_check
          CHECK (status IN ('borrador', 'firmada'))
    `);
  }
}
