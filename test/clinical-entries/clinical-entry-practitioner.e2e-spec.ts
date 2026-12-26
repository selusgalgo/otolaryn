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

// Fase 1 · autoría: profesional responsable (practitioner_user_id) aparte de
// quién escribe la consulta (author_user_id), con «Pasa consulta» comprobado
// en el servidor para los cuatro tipos de usuario:
//   - Profesional (siempre pasa consulta),
//   - Administrador que pasa consulta (staff_function 'profesional'),
//   - Administrador que no pasa consulta,
//   - Recepción (nunca).

interface LoginResponse {
  accessToken: string;
}

interface EntryResponse {
  id: string;
  status: 'borrador' | 'firmada';
  authorUserId: string;
  practitionerUserId: string | null;
  authorName?: string | null;
  practitionerName?: string | null;
}

interface Suggestion {
  practitionerId: string | null;
  source: 'cita' | 'usuario' | null;
  options: { id: string }[];
}

const PASSWORD = 'Practitioner-Passw0rd1!';

describe('Consultas — profesional responsable y «Pasa consulta»', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenant: TestTenant;
  let otherTenant: TestTenant;

  let tokenProfesional: string;
  let tokenOtroProfesional: string;
  let tokenAdminConsulta: string;
  let tokenAdminSinConsulta: string;
  let tokenRecepcion: string;
  let profesionalId: string;
  let otroProfesionalId: string;
  let adminConsultaId: string;
  let adminSinConsultaId: string;
  let recepcionId: string;

  // Un día sin citas (para los casos "sin cita") y otro con una cita del
  // paciente con la profesional. Lejos de hoy para no chocar con otros tests.
  const DAY_WITHOUT = '2031-03-10';
  const DAY_WITH = '2031-03-12';
  // Las citas de la prueba de «solo a quien pasa consulta», en un tercer día.
  const DAY_BOOKING = '2031-03-14';
  const at = (day: string, hhmm: string) =>
    // Marzo de 2031: Madrid en horario de invierno (UTC+1).
    new Date(`${day}T${hhmm}:00+01:00`).toISOString();

  async function insertUser(
    role: 'admin' | 'profesional' | 'recepcion',
    tag: string,
    staffFunction: 'profesional' | null = null,
  ): Promise<{ email: string; id: string }> {
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const email = `practitioner-${tag}-${Date.now()}@rls-test.local`;
    const {
      rows: [{ id }],
    } = await owner.query<{ id: string }>(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, staff_function, first_name, last_name)
       VALUES ($1, $2, $3, $4, $5, 'Resp', $6) RETURNING id`,
      [tenant.id, email, hash, role, staffFunction, tag],
    );
    return { email, id };
  }

  async function login(identifier: string, password = PASSWORD) {
    const res = await request(server)
      .post('/auth/login')
      .send({ identifier, password });
    return (res.body as LoginResponse).accessToken;
  }

  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  const createEntry = (token: string, body: Record<string, unknown>) =>
    request(server)
      .post(`/patients/${tenant.patientId}/clinical-entries`)
      .set(as(token))
      .send({ chiefComplaint: 'Otalgia', ...body });

  const createDraft = (token: string, body: Record<string, unknown>) =>
    request(server)
      .post(`/patients/${tenant.patientId}/clinical-entry-drafts`)
      .set(as(token))
      .send(body);

  const suggest = (token: string, visitDate: string) =>
    request(server)
      .get(
        `/patients/${tenant.patientId}/clinical-entries/responsible-options?visitDate=${encodeURIComponent(visitDate)}`,
      )
      .set(as(token));

  beforeAll(async () => {
    owner = ownerPool();
    [tenant, otherTenant] = await createTestTenants(owner, {
      openAllHours: true,
    });
    const profesional = await insertUser('profesional', 'profesional');
    const otro = await insertUser('profesional', 'otro');
    const adminConsulta = await insertUser(
      'admin',
      'admin-consulta',
      'profesional',
    );
    const adminSin = await insertUser('admin', 'admin-sin');
    const recepcion = await insertUser('recepcion', 'recepcion');
    profesionalId = profesional.id;
    otroProfesionalId = otro.id;
    adminConsultaId = adminConsulta.id;
    adminSinConsultaId = adminSin.id;
    recepcionId = recepcion.id;

    app = await createTestApp();
    server = app.getHttpServer() as Server;
    tokenProfesional = await login(profesional.email);
    tokenOtroProfesional = await login(otro.email);
    tokenAdminConsulta = await login(adminConsulta.email);
    tokenAdminSinConsulta = await login(adminSin.email);
    tokenRecepcion = await login(recepcion.email);

    // La cita del paciente con la profesional, dada por recepción.
    const appt = await request(server)
      .post(`/patients/${tenant.patientId}/appointments`)
      .set(as(tokenRecepcion))
      .send({
        scheduledAt: at(DAY_WITH, '10:00'),
        durationMinutes: 30,
        practitionerId: profesionalId,
      });
    expect(appt.status).toBe(201);
  }, 60000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenant, otherTenant]);
    await owner.end();
  });

  describe('citas: solo se dan a quien pasa consulta', () => {
    const book = (practitionerId: string, hhmm: string) =>
      request(server)
        .post(`/patients/${tenant.patientId}/appointments`)
        .set(as(tokenRecepcion))
        .send({
          scheduledAt: at(DAY_BOOKING, hhmm),
          durationMinutes: 15,
          practitionerId,
        });

    it('a un profesional o a un administrador que pasa consulta, sí', async () => {
      expect((await book(otroProfesionalId, '09:00')).status).toBe(201);
      expect((await book(adminConsultaId, '09:30')).status).toBe(201);
    });

    it('a un administrador que no pasa consulta o a recepción, no (400)', async () => {
      expect((await book(adminSinConsultaId, '11:00')).status).toBe(400);
      expect((await book(recepcionId, '11:30')).status).toBe(400);
    });
  });

  describe('profesional responsable al crear una consulta', () => {
    it('Profesional sin cita: es el responsable y el autor', async () => {
      const res = await createEntry(tokenOtroProfesional, {
        visitDate: at(DAY_WITHOUT, '12:00'),
      });
      expect(res.status).toBe(201);
      const body = res.body as EntryResponse;
      expect(body.practitionerUserId).toBe(otroProfesionalId);
      expect(body.authorUserId).toBe(otroProfesionalId);
    });

    it('Administrador que pasa consulta, sin cita: es el responsable', async () => {
      const res = await createEntry(tokenAdminConsulta, {
        visitDate: at(DAY_WITHOUT, '12:30'),
      });
      expect(res.status).toBe(201);
      expect((res.body as EntryResponse).practitionerUserId).toBe(
        adminConsultaId,
      );
    });

    // Fase 2: guardar directamente es firmar, y firma solo el responsable.
    // Quien escribe por otro empieza un borrador, que se queda con el
    // responsable de la cita; si intenta guardarla firmada, 403.
    it('con cita ese día, el responsable es el de la cita aunque escriba otro', async () => {
      for (const [token, authorId] of [
        [tokenAdminSinConsulta, adminSinConsultaId],
        [tokenOtroProfesional, otroProfesionalId],
        [tokenAdminConsulta, adminConsultaId],
      ] as const) {
        const draft = await createDraft(token, {
          visitDate: at(DAY_WITH, '10:20'),
        });
        expect(draft.status).toBe(201);
        const body = draft.body as EntryResponse;
        expect(body.practitionerUserId).toBe(profesionalId);
        expect(body.authorUserId).toBe(authorId);

        const direct = await createEntry(token, {
          visitDate: at(DAY_WITH, '10:20'),
        });
        expect(direct.status).toBe(403);
      }
      const mine = await createEntry(tokenProfesional, {
        visitDate: at(DAY_WITH, '10:20'),
      });
      expect(mine.status).toBe(201);
      expect((mine.body as EntryResponse).practitionerUserId).toBe(
        profesionalId,
      );
    });

    it('Administrador que no pasa consulta: no guarda consultas firmadas, sí borradores para otro', async () => {
      for (const practitionerId of [undefined, otroProfesionalId]) {
        const res = await createEntry(tokenAdminSinConsulta, {
          visitDate: at(DAY_WITHOUT, '13:00'),
          ...(practitionerId ? { practitionerId } : {}),
        });
        expect(res.status).toBe(403);
        expect(JSON.stringify(res.body)).toContain('pasa consulta');
      }

      const chosen = await createDraft(tokenAdminSinConsulta, {
        visitDate: at(DAY_WITHOUT, '13:00'),
        practitionerId: otroProfesionalId,
      });
      expect(chosen.status).toBe(201);
      expect((chosen.body as EntryResponse).practitionerUserId).toBe(
        otroProfesionalId,
      );
      expect((chosen.body as EntryResponse).authorUserId).toBe(
        adminSinConsultaId,
      );
    });

    it('no se puede elegir como responsable a quien no pasa consulta', async () => {
      for (const practitionerId of [adminSinConsultaId, recepcionId]) {
        const res = await createEntry(tokenAdminConsulta, {
          visitDate: at(DAY_WITHOUT, '14:00'),
          practitionerId,
        });
        expect(res.status).toBe(400);
      }
    });

    it('un usuario de otra clínica tampoco puede ser responsable', async () => {
      const {
        rows: [{ id }],
      } = await owner.query<{ id: string }>(
        `SELECT id FROM iam.users WHERE tenant_id = $1 LIMIT 1`,
        [otherTenant.id],
      );
      const res = await createEntry(tokenAdminConsulta, {
        practitionerId: id,
      });
      expect(res.status).toBe(400);
    });

    it('Recepción no puede crear consultas (403)', async () => {
      const res = await createEntry(tokenRecepcion, {
        practitionerId: profesionalId,
      });
      expect(res.status).toBe(403);
    });

    it('el listado muestra responsable y autor por separado', async () => {
      const draft = await createDraft(tokenAdminSinConsulta, {
        visitDate: at(DAY_WITHOUT, '15:00'),
        practitionerId: profesionalId,
      });
      const created = await request(server)
        .post(
          `/clinical-entry-drafts/${(draft.body as EntryResponse).id}/finalize`,
        )
        .set(as(tokenProfesional))
        .send({ chiefComplaint: 'Revisión' });
      expect(created.status).toBe(200);
      const list = await request(server)
        .get(`/patients/${tenant.patientId}/clinical-entries?pageSize=100`)
        .set(as(tokenAdminConsulta));
      const seen = (list.body as { data: EntryResponse[] }).data.find(
        (e) => e.id === (created.body as EntryResponse).id,
      );
      expect(seen?.practitionerName).toBe('Resp profesional');
      expect(seen?.authorName).toBe('Resp admin-sin');

      const detail = await request(server)
        .get(`/clinical-entries/${(created.body as EntryResponse).id}`)
        .set(as(tokenProfesional));
      expect(detail.status).toBe(200);
      expect((detail.body as EntryResponse).practitionerName).toBe(
        'Resp profesional',
      );
    });
  });

  describe('sugerencia para el formulario', () => {
    const pick = (body: Suggestion) => ({
      practitionerId: body.practitionerId,
      source: body.source,
    });

    it('con cita: el de la cita; sin cita: el usuario si pasa consulta; si no, ninguno', async () => {
      const withAppt = await suggest(
        tokenAdminSinConsulta,
        at(DAY_WITH, '10:05'),
      );
      expect(withAppt.status).toBe(200);
      expect(pick(withAppt.body as Suggestion)).toEqual({
        practitionerId: profesionalId,
        source: 'cita',
      });

      expect(
        pick(
          (await suggest(tokenAdminConsulta, at(DAY_WITHOUT, '10:00')))
            .body as Suggestion,
        ),
      ).toEqual({ practitionerId: adminConsultaId, source: 'usuario' });
      expect(
        pick(
          (await suggest(tokenAdminSinConsulta, at(DAY_WITHOUT, '10:00')))
            .body as Suggestion,
        ),
      ).toEqual({ practitionerId: null, source: null });
      expect(
        (await suggest(tokenRecepcion, at(DAY_WITHOUT, '10:00'))).status,
      ).toBe(403);
    });

    it('la lista solo trae a quien pasa consulta, también para un profesional', async () => {
      const res = await suggest(tokenProfesional, at(DAY_WITHOUT, '10:00'));
      expect(res.status).toBe(200);
      const ids = (res.body as Suggestion).options.map((o) => o.id);
      expect(ids).toEqual(
        expect.arrayContaining([
          profesionalId,
          otroProfesionalId,
          adminConsultaId,
        ]),
      );
      expect(ids).not.toContain(adminSinConsultaId);
      expect(ids).not.toContain(recepcionId);
    });
  });

  describe('borradores y edición', () => {
    it('un borrador sin responsable se guarda; se elige después y lo firma el elegido', async () => {
      const draft = await createDraft(tokenAdminSinConsulta, {
        visitDate: at(DAY_WITHOUT, '16:00'),
        diagnosis: 'Pendiente',
      });
      expect(draft.status).toBe(201);
      const id = (draft.body as EntryResponse).id;
      expect((draft.body as EntryResponse).practitionerUserId).toBeNull();

      // Quien lo escribe no pasa consulta: no lo firma, elija a quien elija.
      const byAuthor = await request(server)
        .post(`/clinical-entry-drafts/${id}/finalize`)
        .set(as(tokenAdminSinConsulta))
        .send({ chiefComplaint: 'Revisión', practitionerId: profesionalId });
      expect(byAuthor.status).toBe(403);

      const chosen = await request(server)
        .patch(`/clinical-entry-drafts/${id}`)
        .set(as(tokenAdminSinConsulta))
        .send({ practitionerId: profesionalId });
      expect(chosen.status).toBe(200);

      const signed = await request(server)
        .post(`/clinical-entry-drafts/${id}/finalize`)
        .set(as(tokenProfesional))
        .send({ chiefComplaint: 'Revisión' });
      expect(signed.status).toBe(200);
      expect((signed.body as EntryResponse).practitionerUserId).toBe(
        profesionalId,
      );
      expect((signed.body as EntryResponse).authorUserId).toBe(
        adminSinConsultaId,
      );
    });

    it('el responsable ve y continúa el borrador que escribe otro; otro profesional no', async () => {
      const draft = await createDraft(tokenAdminSinConsulta, {
        visitDate: at(DAY_WITHOUT, '17:00'),
        practitionerId: profesionalId,
        diagnosis: 'Empezado por administración',
      });
      expect(draft.status).toBe(201);
      const id = (draft.body as EntryResponse).id;

      const mine = await request(server)
        .get(`/clinical-entries/${id}`)
        .set(as(tokenProfesional));
      expect(mine.status).toBe(200);
      const patch = await request(server)
        .patch(`/clinical-entry-drafts/${id}`)
        .set(as(tokenProfesional))
        .send({ diagnosis: 'Lo termina la profesional' });
      expect(patch.status).toBe(200);

      const other = await request(server)
        .get(`/clinical-entries/${id}`)
        .set(as(tokenOtroProfesional));
      expect(other.status).toBe(404);
      const otherPatch = await request(server)
        .patch(`/clinical-entry-drafts/${id}`)
        .set(as(tokenOtroProfesional))
        .send({ diagnosis: 'No' });
      expect(otherPatch.status).toBe(403);
    });

    it('un borrador no acepta como responsable a quien no pasa consulta', async () => {
      const res = await createDraft(tokenAdminConsulta, {
        practitionerId: recepcionId,
      });
      expect(res.status).toBe(400);
    });

    it('una consulta firmada no la edita nadie; recepción ni siquiera llega (403)', async () => {
      const created = await createEntry(tokenProfesional, {
        visitDate: at(DAY_WITHOUT, '18:00'),
        practitionerId: profesionalId,
      });
      expect(created.status).toBe(201);
      const id = (created.body as EntryResponse).id;
      const edit = (token: string) =>
        request(server)
          .patch(`/clinical-entries/${id}`)
          .set(as(token))
          .send({ diagnosis: `Editado ${Date.now()}` });

      expect((await edit(tokenProfesional)).status).toBe(409);
      expect((await edit(tokenAdminSinConsulta)).status).toBe(409);
      expect((await edit(tokenAdminConsulta)).status).toBe(409);
      expect((await edit(tokenOtroProfesional)).status).toBe(409);
      expect((await edit(tokenRecepcion)).status).toBe(403);
    });
  });
});
