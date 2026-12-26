import { MigrationInterface, QueryRunner } from 'typeorm';

// Catálogo único de tipos de cita (nombre, duración y profesionales) para la
// Agenda y WhatsApp. Hasta ahora solo existían dentro de la configuración de
// WhatsApp (iam.whatsapp_booking_settings.features.visitTypes, un JSON).
//
// - iam.appointment_types: un tipo por fila. practitioner_ids vacío: lo
//   atiende cualquiera que pase consulta. whatsapp: se ofrece al reservar por
//   WhatsApp. archived_at: quitado del catálogo, pero las citas que ya lo
//   tienen lo siguen enseñando.
// - Los tipos de WhatsApp se copian con el mismo id, así que las citas ya
//   reservadas (appointments.whatsapp_visit_type) siguen apuntando a su tipo.
//   Después se quitan del JSON: el catálogo pasa a ser el único sitio.
// - appointments.appointment_type_id: el tipo de la cita, también si se da
//   desde la Agenda. Se rellena con el de las citas de WhatsApp.
//
// Revertir: down vuelve a escribir en el JSON los tipos que se reservan por
// WhatsApp (los que no tengan ningún profesional habilitado para WhatsApp se
// pierden, porque el JSON exigía al menos uno) y borra la columna y la tabla.
// El tipo de las citas dadas desde la Agenda se pierde; el de las de WhatsApp
// sigue en whatsapp_visit_type, que esta migración no toca.
export class AppointmentTypes1740000000000 implements MigrationInterface {
  name = 'AppointmentTypes1740000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE iam.appointment_types (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES iam.tenants(id) ON DELETE CASCADE,
        name text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 60),
        duration_minutes integer NOT NULL
          CHECK (duration_minutes BETWEEN 5 AND 480),
        practitioner_ids uuid[] NOT NULL DEFAULT '{}',
        whatsapp boolean NOT NULL DEFAULT false,
        position integer NOT NULL DEFAULT 0,
        archived_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT appointment_types_tenant_id_uq UNIQUE (tenant_id, id)
      )
    `);
    await queryRunner.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON iam.appointment_types TO otolaryn_app
    `);

    await queryRunner.query(`
      INSERT INTO iam.appointment_types
        (id, tenant_id, name, duration_minutes, practitioner_ids, whatsapp, position)
      SELECT (t.item->>'id')::uuid, s.tenant_id,
        left(btrim(t.item->>'name'), 60),
        least(greatest((t.item->>'durationMinutes')::integer, 5), 480),
        ARRAY(SELECT jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(t.item->'practitionerIds') = 'array'
            THEN t.item->'practitionerIds' ELSE '[]'::jsonb END)::uuid),
        true, (t.n - 1)::integer
      FROM iam.whatsapp_booking_settings s
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(s.features->'visitTypes') = 'array'
          THEN s.features->'visitTypes' ELSE '[]'::jsonb END
      ) WITH ORDINALITY AS t(item, n)
      WHERE btrim(COALESCE(t.item->>'name', '')) <> ''
      ON CONFLICT (id) DO NOTHING
    `);

    await queryRunner.query(`
      ALTER TABLE public.appointments
        ADD COLUMN appointment_type_id uuid,
        ADD CONSTRAINT appointments_appointment_type_fk
          FOREIGN KEY (tenant_id, appointment_type_id)
          REFERENCES iam.appointment_types (tenant_id, id)
    `);

    // appointments tiene FORCE ROW LEVEL SECURITY: tenant a tenant.
    const tenants = (await queryRunner.query(`SELECT id FROM iam.tenants`)) as {
      id: string;
    }[];
    for (const tenant of tenants) {
      await queryRunner.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await queryRunner.query(
        `UPDATE public.appointments a SET appointment_type_id = t.id
           FROM iam.appointment_types t
          WHERE a.tenant_id = $1 AND t.tenant_id = a.tenant_id
            AND t.id::text = a.whatsapp_visit_type`,
        [tenant.id],
      );
    }

    await queryRunner.query(`
      UPDATE iam.whatsapp_booking_settings
         SET features = features - 'visitTypes'
       WHERE features ? 'visitTypes'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE iam.whatsapp_booking_settings s
         SET features = COALESCE(s.features, '{}'::jsonb) || jsonb_build_object(
           'visitTypes', COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
                 'id', t.id, 'name', t.name,
                 'durationMinutes', t.duration_minutes,
                 'practitionerIds', to_jsonb(p.ids)
               ) ORDER BY t.position, t.name)
               FROM iam.appointment_types t
               CROSS JOIN LATERAL (
                 SELECT CASE WHEN cardinality(t.practitioner_ids) > 0
                   THEN ARRAY(SELECT unnest(t.practitioner_ids)
                              INTERSECT SELECT unnest(s.practitioner_ids))
                   ELSE s.practitioner_ids END AS ids
               ) p
              WHERE t.tenant_id = s.tenant_id AND t.whatsapp
                AND t.archived_at IS NULL AND cardinality(p.ids) > 0
           ), '[]'::jsonb))
    `);
    await queryRunner.query(`
      ALTER TABLE public.appointments
        DROP CONSTRAINT appointments_appointment_type_fk,
        DROP COLUMN appointment_type_id
    `);
    await queryRunner.query(`DROP TABLE iam.appointment_types`);
  }
}
