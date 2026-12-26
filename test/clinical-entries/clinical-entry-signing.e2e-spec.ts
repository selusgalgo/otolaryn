import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { createTestApp } from '../rls/support/app';
import { ownerPool } from '../rls/support/pools';
import {
  createTestTenants,
  destroyTestTenants,
  TestTenant,
} from '../rls/support/fixtures';

// Fase 2 · cita, consulta y firma, comprobado en el servidor:
//   - firma solo el profesional responsable, con su cuenta, y si pasa consulta;
//     ser administrador no permite firmar consultas de otros;
//   - una consulta firmada (o anterior a la firma) no se modifica ni se elimina:
//     los cambios van en adendas (profesionales y administradores);
//   - un administrador reasigna un borrador con motivo, y firma el nuevo;
//   - «Iniciar consulta» desde una cita: borrador con su profesional y motivo,
//     el mismo si se repite, y al firmar la cita pasa a «Completada».

interface EntryResponse {
  id: string;
  status: 'borrador' | 'firmada' | 'historica';
  practitionerUserId: string | null;
  signedAt: string | null;
  signedByUserId: string | null;
  appointmentId: string | null;
  chiefComplaint: string;
}

const PASSWORD = 'Signing-Passw0rd1!';
const DAY = '2031-05-13';
const at = (hhmm: string) =>
  // Mayo de 2031: Madrid en horario de verano (UTC+2).
  new Date(`${DAY}T${hhmm}:00+02:00`).toISOString();

describe('Consultas — firma, adendas y reasignación', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenant: TestTenant;

  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  async function insertUser(
    role: 'admin' | 'profesional' | 'recepcion',
    tag: string,
    staffFunction: 'profesional' | null = null,
  ) {
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const email = `signing-${tag}-${Date.now()}@rls-test.local`;
    const {
      rows: [{ id }],
    } = await owner.query<{ id: string }>(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, staff_function, first_name, last_name)
       VALUES ($1, $2, $3, $4, $5, 'Firma', $6) RETURNING id`,
      [tenant.id, email, hash, role, staffFunction, tag],
    );
    const res = await request(server)
      .post('/auth/login')
      .send({ identifier: email, password: PASSWORD });
    tokens[tag] = (res.body as { accessToken: string }).accessToken;
    ids[tag] = id;
  }

  const as = (tag: string) => ({ Authorization: `Bearer ${tokens[tag]}` });

  const createDraft = (tag: string, body: Record<string, unknown> = {}) =>
    request(server)
      .post(`/patients/${tenant.patientId}/clinical-entry-drafts`)
      .set(as(tag))
      .send({ chiefComplaint: 'Otalgia', ...body });

  const finalize = (
    tag: string,
    id: string,
    body: Record<string, unknown> = {},
  ) =>
    request(server)
      .post(`/clinical-entry-drafts/${id}/finalize`)
      .set(as(tag))
      .send({ chiefComplaint: 'Otalgia derecha', ...body });

  async function signedEntry(): Promise<EntryResponse> {
    const draft = await createDraft('profesional', {
      practitionerId: ids.profesional,
    });
    expect(draft.status).toBe(201);
    const signed = await finalize(
      'profesional',
      (draft.body as EntryResponse).id,
    );
    expect(signed.status).toBe(200);
    return signed.body as EntryResponse;
  }

  beforeAll(async () => {
    owner = ownerPool();
    [tenant] = await createTestTenants(owner, { openAllHours: true });
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    await insertUser('profesional', 'profesional');
    await insertUser('profesional', 'otro');
    await insertUser('admin', 'admin-consulta', 'profesional');
    await insertUser('admin', 'admin-sin');
    await insertUser('recepcion', 'recepcion');
  }, 60000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenant]);
    await owner.end();
  });

  describe('quién firma', () => {
    it('el responsable firma: queda cerrada con fecha, hora y firmante', async () => {
      const entry = await signedEntry();
      expect(entry.status).toBe('firmada');
      expect(entry.signedByUserId).toBe(ids.profesional);
      expect(entry.signedAt).not.toBeNull();
    });

    it('rechaza firmar una consulta ajena (otro profesional)', async () => {
      const draft = await createDraft('profesional', {
        practitionerId: ids.profesional,
      });
      const id = (draft.body as EntryResponse).id;
      expect((await finalize('otro', id)).status).toBe(403);
    });

    it('ser administrador no permite firmar consultas de otros', async () => {
      // La escribe un administrador sin «Pasa consulta» para la profesional.
      const draft = await createDraft('admin-sin', {
        practitionerId: ids.profesional,
      });
      expect(draft.status).toBe(201);
      const id = (draft.body as EntryResponse).id;
      expect((await finalize('admin-sin', id)).status).toBe(403);
      expect((await finalize('admin-consulta', id)).status).toBe(403);
      // La responsable sí.
      const signed = await finalize('profesional', id);
      expect(signed.status).toBe(200);
      expect((signed.body as EntryResponse).signedByUserId).toBe(
        ids.profesional,
      );
    });

    it('rechaza firmar sin «Pasa consulta»', async () => {
      const draft = await createDraft('admin-consulta', {
        practitionerId: ids['admin-consulta'],
      });
      const id = (draft.body as EntryResponse).id;
      // Le quitan «Pasa consulta» antes de firmar.
      await owner.query(
        `UPDATE iam.users SET staff_function = NULL WHERE id = $1`,
        [ids['admin-consulta']],
      );
      try {
        const res = await finalize('admin-consulta', id);
        expect(res.status).toBe(403);
        expect(JSON.stringify(res.body)).toContain('pasa consulta');
      } finally {
        await owner.query(
          `UPDATE iam.users SET staff_function = 'profesional' WHERE id = $1`,
          [ids['admin-consulta']],
        );
      }
    });

    it('guardar directamente también es firmar: solo el responsable', async () => {
      const post = (tag: string, body: Record<string, unknown>) =>
        request(server)
          .post(`/patients/${tenant.patientId}/clinical-entries`)
          .set(as(tag))
          .send({ chiefComplaint: 'Otalgia', visitDate: DAY, ...body });
      expect(
        (await post('admin-sin', { practitionerId: ids.profesional })).status,
      ).toBe(403);
      const own = await post('profesional', {});
      expect(own.status).toBe(201);
      expect((own.body as EntryResponse).status).toBe('firmada');
    });

    it('el responsable lo elige quien escribe; el responsable no se lo cambia', async () => {
      const draft = await createDraft('admin-sin', {
        practitionerId: ids.profesional,
      });
      const id = (draft.body as EntryResponse).id;
      // La responsable no puede pasársela a otro (ni quedársela otro).
      const byResponsible = await request(server)
        .patch(`/clinical-entry-drafts/${id}`)
        .set(as('profesional'))
        .send({ practitionerId: ids.otro });
      expect(byResponsible.status).toBe(403);
      const signAsOther = await finalize('profesional', id, {
        practitionerId: ids.otro,
      });
      expect(signAsOther.status).toBe(403);
      // Quien la escribe sí lo cambia mientras la escribe.
      const byAuthor = await request(server)
        .patch(`/clinical-entry-drafts/${id}`)
        .set(as('admin-sin'))
        .send({ practitionerId: ids.otro });
      expect(byAuthor.status).toBe(200);
      expect((byAuthor.body as EntryResponse).practitionerUserId).toBe(
        ids.otro,
      );
      // Y ya no la firma la anterior.
      expect((await finalize('profesional', id)).status).toBe(403);
    });
  });

  describe('una consulta cerrada no se toca', () => {
    it('rechaza modificar una consulta firmada', async () => {
      const entry = await signedEntry();
      for (const tag of ['profesional', 'admin-consulta', 'admin-sin']) {
        const res = await request(server)
          .patch(`/clinical-entries/${entry.id}`)
          .set(as(tag))
          .send({ diagnosis: 'Cambiado' });
        expect(res.status).toBe(409);
      }
      // El borrador tampoco se puede reabrir por su ruta.
      const viaDraft = await request(server)
        .patch(`/clinical-entry-drafts/${entry.id}`)
        .set(as('profesional'))
        .send({ diagnosis: 'Cambiado' });
      expect(viaDraft.status).toBe(404);
    });

    it('rechaza eliminar una consulta firmada, también a un administrador', async () => {
      const entry = await signedEntry();
      const res = await request(server)
        .delete(`/clinical-entries/${entry.id}`)
        .set(as('admin-sin'));
      expect(res.status).toBe(409);
    });

    it('rechaza reasignar una consulta firmada', async () => {
      const entry = await signedEntry();
      const res = await request(server)
        .post(`/clinical-entries/${entry.id}/reassign`)
        .set(as('admin-sin'))
        .send({ practitionerId: ids.otro, reason: 'Error' });
      expect(res.status).toBe(409);
    });

    it('una consulta anterior a la firma tampoco se modifica ni se elimina', async () => {
      const client = await owner.connect();
      let id: string;
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
          tenant.id,
        ]);
        ({
          rows: [{ id }],
        } = await client.query<{ id: string }>(
          `INSERT INTO public.clinical_entries
             (tenant_id, patient_id, author_user_id, practitioner_user_id, chief_complaint, visit_date)
           VALUES ($1, $2, $3, $3, 'Antigua', now()) RETURNING id`,
          [tenant.id, tenant.patientId, ids.profesional],
        ));
        const status = await client.query<{ status: string }>(
          `SELECT status FROM public.clinical_entries WHERE id = $1`,
          [id],
        );
        // Lo que no pasa por la firma nunca sale «firmado».
        expect(status.rows[0].status).toBe('historica');
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      const patch = await request(server)
        .patch(`/clinical-entries/${id}`)
        .set(as('profesional'))
        .send({ diagnosis: 'Cambiado' });
      expect(patch.status).toBe(409);
      const del = await request(server)
        .delete(`/clinical-entries/${id}`)
        .set(as('admin-sin'));
      expect(del.status).toBe(409);
    });

    it('la base de datos rechaza una firma de alguien que no es el responsable', async () => {
      const entry = await signedEntry();
      const client = await owner.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
          tenant.id,
        ]);
        await expect(
          client.query(
            `UPDATE public.clinical_entries SET signed_by_user_id = $2 WHERE id = $1`,
            [entry.id, ids.otro],
          ),
        ).rejects.toThrow(/clinical_entries_signed_check/);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });
  });

  describe('adendas', () => {
    const addendum = (tag: string, id: string, body: Record<string, unknown>) =>
      request(server)
        .post(`/clinical-entries/${id}/addenda`)
        .set(as(tag))
        .send(body);

    it('profesionales y administradores añaden adendas con autor, fecha y motivo', async () => {
      const entry = await signedEntry();
      for (const tag of ['otro', 'admin-sin']) {
        const res = await addendum(tag, entry.id, {
          reason: 'Resultado de audiometría',
          content: 'Hipoacusia leve',
        });
        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({
          authorUserId: ids[tag],
          reason: 'Resultado de audiometría',
        });
      }
      const list = await request(server)
        .get(`/clinical-entries/${entry.id}/addenda`)
        .set(as('profesional'));
      expect(list.status).toBe(200);
      expect(list.body).toHaveLength(2);
      // La consulta sigue igual.
      const after = await request(server)
        .get(`/clinical-entries/${entry.id}`)
        .set(as('profesional'));
      expect((after.body as EntryResponse).chiefComplaint).toContain(
        'Otalgia derecha',
      );
    });

    it('Recepción no añade ni lee adendas', async () => {
      const entry = await signedEntry();
      expect(
        (
          await addendum('recepcion', entry.id, {
            reason: 'x',
            content: 'y',
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(server)
            .get(`/clinical-entries/${entry.id}/addenda`)
            .set(as('recepcion'))
        ).status,
      ).toBe(403);
    });

    it('exige motivo y contenido, y no se añade a un borrador', async () => {
      const entry = await signedEntry();
      expect(
        (await addendum('profesional', entry.id, { reason: ' ', content: 'y' }))
          .status,
      ).toBe(400);
      const draft = await createDraft('profesional', {
        practitionerId: ids.profesional,
      });
      expect(
        (
          await addendum('profesional', (draft.body as EntryResponse).id, {
            reason: 'x',
            content: 'y',
          })
        ).status,
      ).toBe(409);
    });
  });

  describe('reasignar un borrador', () => {
    it('un administrador lo reasigna con motivo; firma el nuevo responsable', async () => {
      const draft = await createDraft('profesional', {
        practitionerId: ids.profesional,
      });
      const id = (draft.body as EntryResponse).id;
      const res = await request(server)
        .post(`/clinical-entries/${id}/reassign`)
        .set(as('admin-sin'))
        .send({ practitionerId: ids.otro, reason: 'Baja de la doctora' });
      expect(res.status).toBe(201);
      expect((res.body as EntryResponse).practitionerUserId).toBe(ids.otro);

      const log = await request(server)
        .get(`/clinical-entries/${id}/reassignments`)
        .set(as('admin-sin'));
      expect(log.body).toEqual([
        expect.objectContaining({
          fromPractitionerUserId: ids.profesional,
          fromPractitionerName: 'Firma profesional',
          toPractitionerUserId: ids.otro,
          toPractitionerName: 'Firma otro',
          byUserId: ids['admin-sin'],
          reason: 'Baja de la doctora',
        }),
      ]);

      expect((await finalize('profesional', id)).status).toBe(403);
      expect((await finalize('otro', id)).status).toBe(200);
    });

    it('solo un administrador reasigna, y siempre con motivo', async () => {
      const draft = await createDraft('profesional', {
        practitionerId: ids.profesional,
      });
      const id = (draft.body as EntryResponse).id;
      const reassign = (tag: string, body: Record<string, unknown>) =>
        request(server)
          .post(`/clinical-entries/${id}/reassign`)
          .set(as(tag))
          .send(body);
      expect(
        (
          await reassign('profesional', {
            practitionerId: ids.otro,
            reason: 'x',
          })
        ).status,
      ).toBe(403);
      expect(
        (await reassign('admin-sin', { practitionerId: ids.otro, reason: '' }))
          .status,
      ).toBe(400);
      // A quien no pasa consulta, no.
      expect(
        (
          await reassign('admin-sin', {
            practitionerId: ids['admin-sin'],
            reason: 'x',
          })
        ).status,
      ).toBe(400);
    });

    // Visto en el navegador: la autora (administradora) tenía el borrador
    // abierto, otro administrador —o ella misma— lo reasignaba, y el siguiente
    // autoguardado devolvía el responsable anterior sin dejar rastro.
    it('reasignado, el autor ya no le cambia el responsable al guardar', async () => {
      const draft = await createDraft('admin-sin', {
        practitionerId: ids.profesional,
      });
      const id = (draft.body as EntryResponse).id;
      const reassigned = await request(server)
        .post(`/clinical-entries/${id}/reassign`)
        .set(as('admin-sin'))
        .send({ practitionerId: ids.otro, reason: 'Pasa consulta otro' });
      expect(reassigned.status).toBe(201);

      const staleSave = await request(server)
        .patch(`/clinical-entry-drafts/${id}`)
        .set(as('admin-sin'))
        .send({ practitionerId: ids.profesional, diagnosis: 'Otitis' });
      expect(staleSave.status).toBe(403);
      // Con el responsable vigente, guardar sigue funcionando.
      const save = await request(server)
        .patch(`/clinical-entry-drafts/${id}`)
        .set(as('admin-sin'))
        .send({ practitionerId: ids.otro, diagnosis: 'Otitis' });
      expect(save.status).toBe(200);
      expect((save.body as EntryResponse).practitionerUserId).toBe(ids.otro);
    });
  });

  describe('«Iniciar consulta» desde la cita', () => {
    async function book(hhmm: string, notes: string | null = null) {
      const res = await request(server)
        .post(`/patients/${tenant.patientId}/appointments`)
        .set(as('recepcion'))
        .send({
          scheduledAt: at(hhmm),
          durationMinutes: 15,
          practitionerId: ids.profesional,
          ...(notes ? { notes } : {}),
        });
      expect(res.status).toBe(201);
      return (res.body as { id: string }).id;
    }

    const start = (tag: string, appointmentId: string) =>
      request(server)
        .post(`/appointments/${appointmentId}/consultation`)
        .set(as(tag));

    // Una cita de hoy, ya empezada: se mete directamente en la base de datos
    // porque por la API no se da una cita a una hora que ya ha pasado. Cada
    // una, 5 minutos más tarde desde las 00:00 de la clínica, para que no se
    // solapen (appointments_no_double_booking).
    let bookedToday = 0;
    async function bookNow(
      status: 'scheduled' | 'confirmed' | 'arrived' = 'scheduled',
    ): Promise<string> {
      bookedToday += 1;
      const client = await owner.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
          tenant.id,
        ]);
        const {
          rows: [{ id }],
        } = await client.query<{ id: string }>(
          `INSERT INTO public.appointments
             (tenant_id, patient_id, practitioner_id, scheduled_at, duration_minutes, status)
           VALUES ($1, $2, $3,
             (date_trunc('day', now() AT TIME ZONE 'Europe/Madrid')
               + make_interval(mins => $4 * 5)) AT TIME ZONE 'Europe/Madrid',
             5, $5)
           RETURNING id`,
          [tenant.id, tenant.patientId, ids.profesional, bookedToday, status],
        );
        await client.query('COMMIT');
        return id;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const statusOf = async (appointmentId: string) =>
      (
        (
          await request(server)
            .get(`/appointments/${appointmentId}`)
            .set(as('recepcion'))
        ).body as { status: string }
      ).status;

    it('una cita de hoy pasa a «En consulta» al iniciar o retomar su consulta', async () => {
      for (const status of ['scheduled', 'confirmed', 'arrived'] as const) {
        const appointmentId = await bookNow(status);
        expect((await start('profesional', appointmentId)).status).toBe(200);
        expect(await statusOf(appointmentId)).toBe('in_consultation');
      }

      // Recepción la devuelve a «Ha llegado» y el profesional retoma el
      // borrador: vuelve a estar «En consulta».
      const appointmentId = await bookNow();
      const draft = (await start('profesional', appointmentId))
        .body as EntryResponse;
      await request(server)
        .patch(`/appointments/${appointmentId}`)
        .set(as('recepcion'))
        .send({ status: 'arrived' })
        .expect(200);
      const again = await start('profesional', appointmentId);
      expect((again.body as EntryResponse).id).toBe(draft.id);
      expect(await statusOf(appointmentId)).toBe('in_consultation');
    });

    it('con la misma regla que cambiarla a mano: un administrador sí, otro profesional no', async () => {
      const byAdmin = await bookNow();
      expect((await start('admin-sin', byAdmin)).status).toBe(200);
      expect(await statusOf(byAdmin)).toBe('in_consultation');

      // Un profesional no cambia las citas de otro (PATCH da 403).
      const byOther = await bookNow();
      expect((await start('otro', byOther)).status).toBe(200);
      expect(await statusOf(byOther)).toBe('scheduled');
    });

    // Para que el botón diga «Iniciar», «Seguir» o «Ver consulta».
    it('la cita dice si ya tiene consulta; a recepción, solo si está firmada', async () => {
      const appointmentId = await book('14:00');
      const consultationOf = async (tag: string) => {
        const detail = await request(server)
          .get(`/appointments/${appointmentId}`)
          .set(as(tag))
          .expect(200);
        const list = await request(server)
          .get(`/appointments?patientId=${tenant.patientId}&pageSize=100`)
          .set(as(tag))
          .expect(200);
        const status = (detail.body as { consultationStatus: string | null })
          .consultationStatus;
        const inList = (
          list.body as {
            data: { id: string; consultationStatus: string | null }[];
          }
        ).data.find((a) => a.id === appointmentId);
        expect(inList?.consultationStatus).toBe(status);
        return status;
      };

      expect(await consultationOf('profesional')).toBeNull();
      const draft = (await start('profesional', appointmentId))
        .body as EntryResponse;
      expect(await consultationOf('profesional')).toBe('borrador');
      expect(await consultationOf('admin-sin')).toBe('borrador');
      // Recepción nunca ve borradores.
      expect(await consultationOf('recepcion')).toBeNull();

      expect((await finalize('profesional', draft.id)).status).toBe(200);
      expect(await consultationOf('profesional')).toBe('firmada');
      expect(await consultationOf('recepcion')).toBe('firmada');
    });

    it('una cita de otro día sigue pendiente: aún le toca su recordatorio', async () => {
      const appointmentId = await book('13:00');
      expect((await start('profesional', appointmentId)).status).toBe(200);
      expect(await statusOf(appointmentId)).toBe('scheduled');
    });

    // Fase 4: una cita «En consulta» también se completa al firmar.
    it('al firmar completa la cita aunque esté «En consulta»', async () => {
      const appointmentId = await book('12:00');
      const patched = await request(server)
        .patch(`/appointments/${appointmentId}`)
        .set(as('recepcion'))
        .send({ status: 'in_consultation' });
      expect(patched.status).toBe(200);
      const draft = (await start('profesional', appointmentId))
        .body as EntryResponse;
      expect((await finalize('profesional', draft.id)).status).toBe(200);
      const appt = await request(server)
        .get(`/appointments/${appointmentId}`)
        .set(as('recepcion'));
      expect((appt.body as { status: string }).status).toBe('completed');
    });

    it('precarga profesional y motivo, reabre el mismo borrador y al firmar completa la cita', async () => {
      const appointmentId = await book('09:00', 'Revisión de oído');
      const first = await start('profesional', appointmentId);
      expect(first.status).toBe(200);
      const draft = first.body as EntryResponse;
      expect(draft).toMatchObject({
        status: 'borrador',
        appointmentId,
        practitionerUserId: ids.profesional,
      });
      expect(draft.chiefComplaint).toContain('Revisión de oído');

      const again = await start('profesional', appointmentId);
      expect((again.body as EntryResponse).id).toBe(draft.id);

      expect((await finalize('profesional', draft.id)).status).toBe(200);
      const appt = await request(server)
        .get(`/appointments/${appointmentId}`)
        .set(as('recepcion'));
      expect((appt.body as { status: string }).status).toBe('completed');

      // Ya firmada, «Iniciar consulta» lleva a la misma consulta.
      const signed = await start('profesional', appointmentId);
      expect((signed.body as EntryResponse).status).toBe('firmada');
    });

    it('una firma rechazada no completa la cita', async () => {
      const appointmentId = await book('10:00');
      const draft = (await start('profesional', appointmentId))
        .body as EntryResponse;
      expect((await finalize('otro', draft.id)).status).toBe(403);
      const appt = await request(server)
        .get(`/appointments/${appointmentId}`)
        .set(as('recepcion'));
      expect((appt.body as { status: string }).status).toBe('scheduled');
    });

    it('Recepción no inicia consultas; una cita cancelada tampoco', async () => {
      const appointmentId = await book('11:00');
      expect((await start('recepcion', appointmentId)).status).toBe(403);
      const client = await owner.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
          tenant.id,
        ]);
        await client.query(
          `UPDATE public.appointments SET status = 'cancelled' WHERE id = $1`,
          [appointmentId],
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      expect((await start('profesional', appointmentId)).status).toBe(409);
    });
  });
});
