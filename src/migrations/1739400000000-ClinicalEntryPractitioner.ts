import { MigrationInterface, QueryRunner } from 'typeorm';

// Profesional responsable de cada consulta, aparte de quién la escribió.
// Hasta ahora solo existía author_user_id (quien tenía la sesión abierta), y la
// consulta quedaba a su nombre aunque la cita fuera de otro profesional o el
// usuario no pasara consulta. Desde aquí:
//   - practitioner_user_id: el profesional responsable (tiene que pasar
//     consulta; lo comprueba la API al crear, firmar o cambiarlo);
//   - author_user_id: sigue siendo quien la escribió.
//
// Las consultas existentes toman como responsable a su autor (lo único que se
// sabe de ellas); no se corrige ninguna a mano. Un borrador puede quedarse sin
// responsable mientras se escribe (lo empieza alguien que no pasa consulta y
// aún no lo ha elegido); una consulta firmada no (CHECK).
//
// clinical_entries tiene FORCE ROW LEVEL SECURITY: el relleno se hace clínica a
// clínica con set_config, como en las migraciones anteriores.
export class ClinicalEntryPractitioner1739400000000 implements MigrationInterface {
  name = 'ClinicalEntryPractitioner1739400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.clinical_entries
        ADD COLUMN practitioner_user_id uuid NULL REFERENCES iam.users(id)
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
            SET practitioner_user_id = author_user_id
          WHERE tenant_id = $1 AND practitioner_user_id IS NULL`,
        [tenant.id],
      );
    }

    await queryRunner.query(`
      ALTER TABLE public.clinical_entries
        ADD CONSTRAINT clinical_entries_practitioner_signed_check
          CHECK (status = 'borrador' OR practitioner_user_id IS NOT NULL)
    `);
    await queryRunner.query(`
      CREATE INDEX clinical_entries_practitioner_idx
        ON public.clinical_entries (tenant_id, practitioner_user_id)
    `);
  }

  // Revertir solo quita la columna: el autor de cada consulta no se toca, así
  // que se vuelve exactamente a lo de antes. Lo único que se pierde es el
  // responsable de las consultas creadas después del despliegue cuando era
  // distinto de quien la escribió.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS public.clinical_entries_practitioner_idx`,
    );
    await queryRunner.query(`
      ALTER TABLE public.clinical_entries
        DROP CONSTRAINT IF EXISTS clinical_entries_practitioner_signed_check,
        DROP COLUMN IF EXISTS practitioner_user_id
    `);
  }
}
