import { MigrationInterface, QueryRunner } from 'typeorm';

// Estado de las alergias medicamentosas del paciente. Hasta ahora el campo
// vacío significaba a la vez «no tiene alergias» y «nadie se lo ha
// preguntado», y al pasar consulta no se podía distinguir. Desde aquí:
//   - 'registradas':  hay texto en drug_allergies;
//   - 'sin_alergias': alguien comprobó que no tiene alergias conocidas
//                     (drug_allergies_reviewed_at / _by dicen cuándo y quién);
//   - 'sin_preguntar': no consta nada (valor por defecto).
//
// Relleno (decisión de la clínica): todo paciente con texto en
// drug_allergies pasa a 'registradas', diga lo que diga el texto (también
// «No», «Niega»…); se revisan a mano. Ninguno pasa a 'sin_alergias' solo. La
// fecha y el autor de esos quedan vacíos: no se sabe cuándo se registraron.
//
// patients tiene FORCE ROW LEVEL SECURITY: el relleno se hace clínica a
// clínica con set_config, como en las migraciones anteriores.
export class PatientDrugAllergiesStatus1739500000000 implements MigrationInterface {
  name = 'PatientDrugAllergiesStatus1739500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.patients
        ADD COLUMN drug_allergies_status text NOT NULL DEFAULT 'sin_preguntar',
        ADD COLUMN drug_allergies_reviewed_at timestamptz NULL,
        ADD COLUMN drug_allergies_reviewed_by uuid NULL
          REFERENCES iam.users(id) ON DELETE SET NULL
    `);
    // ON DELETE SET NULL, como edited_by_user_id de las revisiones: borrar un
    // usuario no puede fallar por haber revisado alergias; la fecha se queda.

    const tenants = (await queryRunner.query(`SELECT id FROM iam.tenants`)) as {
      id: string;
    }[];
    for (const tenant of tenants) {
      await queryRunner.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await queryRunner.query(
        `UPDATE public.patients
            SET drug_allergies_status = 'registradas'
          WHERE tenant_id = $1
            AND btrim(coalesce(drug_allergies, '')) <> ''`,
        [tenant.id],
      );
    }

    // 'sin_alergias' y 'sin_preguntar' no llevan texto; 'registradas' sí.
    await queryRunner.query(`
      ALTER TABLE public.patients
        ADD CONSTRAINT patients_drug_allergies_status_check CHECK (
          drug_allergies_status IN ('sin_preguntar', 'sin_alergias', 'registradas')
          AND (drug_allergies_status = 'registradas')
              = (btrim(coalesce(drug_allergies, '')) <> '')
        )
    `);
  }

  // Revertir quita las tres columnas y la restricción. El texto de las
  // alergias no se toca, así que se vuelve exactamente a lo de antes. Lo único
  // que se pierde es la marca «Sin alergias conocidas» (con su fecha y autor)
  // de los pacientes revisados después del despliegue.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.patients
        DROP CONSTRAINT IF EXISTS patients_drug_allergies_status_check,
        DROP COLUMN IF EXISTS drug_allergies_reviewed_by,
        DROP COLUMN IF EXISTS drug_allergies_reviewed_at,
        DROP COLUMN IF EXISTS drug_allergies_status
    `);
  }
}
