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

interface LoginResponse {
  accessToken: string;
}

interface AppointmentResponse {
  id: string;
  tenantId: string;
  patientId: string;
  practitionerId: string | null;
  scheduledAt: string;
  durationMinutes: number;
  status: string;
  notes: string | null;
}

interface PatientResponse {
  id: string;
}

interface PaginatedAppointments {
  data: AppointmentResponse[];
  total: number;
  page: number;
  pageSize: number;
}

interface DayScheduleResponse {
  weekday: number;
  slots: { startTime: string; endTime: string }[];
}

interface ScheduleResponse {
  days: DayScheduleResponse[];
}

function decodeSub(token: string): string {
  const payload = JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
  ) as { sub: string };
  return payload.sub;
}

function slot(
  isoStart: string,
  durationMinutes: number,
  practitionerId: string,
) {
  return { scheduledAt: isoStart, durationMinutes, practitionerId };
}

const SECOND_PRACTITIONER_PASSWORD = 'AppointmentsTest-Passw0rd!';

describe('Agenda (appointments)', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let tokenA: string;
  let tokenB: string;
  let practitionerA: string;
  let practitionerA2: string;

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner, { openAllHours: true });

    // A second, unrelated practitioner in the same tenant — needed to prove
    // the no-double-booking constraint is scoped per practitioner, not a
    // blanket "one appointment per clinic per slot" rule.
    const passwordHash = await argon2.hash(SECOND_PRACTITIONER_PASSWORD, {
      type: argon2.argon2id,
    });
    const secondEmail = `second-practitioner-${Date.now()}@rls-test.local`;
    const {
      rows: [{ id: secondId }],
    } = await owner.query<{ id: string }>(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
       VALUES ($1, $2, $3, 'profesional', 'Segundo', 'Practitioner') RETURNING id`,
      [tenantA.id, secondEmail, passwordHash],
    );
    practitionerA2 = secondId;

    app = await createTestApp();
    server = app.getHttpServer() as Server;

    const loginA = await request(server)
      .post('/auth/login')
      .send({ identifier: tenantA.userEmail, password: tenantA.userPassword });
    const loginB = await request(server)
      .post('/auth/login')
      .send({ identifier: tenantB.userEmail, password: tenantB.userPassword });

    tokenA = (loginA.body as LoginResponse).accessToken;
    tokenB = (loginB.body as LoginResponse).accessToken;
    expect(tokenA).toBeDefined();
    expect(tokenB).toBeDefined();
    practitionerA = decodeSub(tokenA);
  }, 30000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner.end();
  });

  it('creates an appointment for an own patient', async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-01-10T09:00:00.000Z', 30, practitionerA));

    expect(res.status).toBe(201);
    const body = res.body as AppointmentResponse;
    expect(body.patientId).toBe(tenantA.patientId);
    expect(body.status).toBe('scheduled');
  });

  it('replays concurrent booking requests once and rejects reuse with different data', async () => {
    const payload = slot('2028-01-10T09:00:00.000Z', 30, practitionerA);
    const book = (body: typeof payload) =>
      request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Idempotency-Key', 'whatsapp-test-message-1')
        .send(body);
    const [first, retry] = await Promise.all([book(payload), book(payload)]);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect((first.body as AppointmentResponse).id).toBe(
      (retry.body as AppointmentResponse).id,
    );
    expect(first.body).not.toHaveProperty('idempotencyKeyHash');
    expect(retry.body).not.toHaveProperty('idempotencyRequestHash');
    const changed = await book({ ...payload, durationMinutes: 45 });
    expect(changed.status).toBe(409);

    const otherTenant = await request(server)
      .post(`/patients/${tenantB.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('Idempotency-Key', 'whatsapp-test-message-1')
      .send(slot('2028-01-10T09:00:00.000Z', 30, decodeSub(tokenB)));
    expect(otherTenant.status).toBe(201);
    expect((otherTenant.body as AppointmentResponse).id).not.toBe(
      (first.body as AppointmentResponse).id,
    );

    await request(server)
      .delete(`/appointments/${(first.body as AppointmentResponse).id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);
    expect((await book(payload)).status).toBe(409);
  });

  it('rejects creating an appointment with no practitionerId (admin/recepcion must pick one)', async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ scheduledAt: '2027-01-10T09:30:00.000Z', durationMinutes: 30 });

    expect(res.status).toBe(400);
  });

  it('returns 404 creating an appointment for a nonexistent patient', async () => {
    const res = await request(server)
      .post('/patients/00000000-0000-0000-0000-000000000000/appointments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-01-10T09:30:00.000Z', 30, practitionerA));

    expect(res.status).toBe(404);
  });

  it("returns 404 creating an appointment for another tenant's patient", async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send(slot('2027-01-10T09:30:00.000Z', 30, decodeSub(tokenB)));

    expect(res.status).toBe(404);
  });

  it('blocks a second appointment for the same practitioner that overlaps an existing one', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-02-01T10:00:00.000Z', 30, practitionerA));
    expect(created.status).toBe(201);

    const overlapping = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-02-01T10:15:00.000Z', 30, practitionerA));

    expect(overlapping.status).toBe(409);
  });

  // This is the exact scenario reported as a bug: two different patients
  // must never end up with the same practitioner at the same date/time.
  // Before practitionerId became mandatory on create, every appointment
  // left it NULL, which made the DB's exclusion constraint a no-op — this
  // is the regression test for that fix.
  it('blocks two different patients from booking the same practitioner at the same time', async () => {
    const secondPatient = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        firstName: 'Segundo',
        lastName: 'Paciente',
        documentId: `DB-${Date.now()}`.slice(0, 20),
        dateOfBirth: '1992-05-05',
        phone: '+34600000099',
      });
    expect(secondPatient.status).toBe(201);
    const secondPatientId = (secondPatient.body as PatientResponse).id;

    const first = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-02-15T09:00:00.000Z', 30, practitionerA));
    expect(first.status).toBe(201);

    const secondPatientSameSlot = await request(server)
      .post(`/patients/${secondPatientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-02-15T09:00:00.000Z', 30, practitionerA));

    expect(secondPatientSameSlot.status).toBe(409);
  });

  it('does not block an overlapping appointment for a different practitioner', async () => {
    const first = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-03-01T11:00:00.000Z', 30, practitionerA));
    expect(first.status).toBe(201);

    const second = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-03-01T11:00:00.000Z', 30, practitionerA2));

    expect(second.status).toBe(201);
  });

  it('frees up the slot once the conflicting appointment is cancelled', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-04-01T12:00:00.000Z', 30, practitionerA));
    const id = (created.body as AppointmentResponse).id;

    const stillBlocked = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-04-01T12:00:00.000Z', 30, practitionerA));
    expect(stillBlocked.status).toBe(409);

    const cancel = await request(server)
      .patch(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'cancelled' });
    expect(cancel.status).toBe(200);
    expect((cancel.body as AppointmentResponse).status).toBe('cancelled');

    const nowAllowed = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-04-01T12:00:00.000Z', 30, practitionerA));
    expect(nowAllowed.status).toBe(201);
  });

  // «Deshacer» tras cancelar (web): la cita vuelve al estado que tenía, salvo
  // que entretanto su hueco se haya dado a otra.
  it('una cita cancelada vuelve a su estado si el hueco sigue libre, y no si ya es de otra', async () => {
    const at = '2027-04-02T12:00:00.000Z';
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot(at, 30, practitionerA));
    expect(created.status).toBe(201);
    const id = (created.body as AppointmentResponse).id;
    const setStatus = (status: string) =>
      request(server)
        .patch(`/appointments/${id}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status });

    expect((await setStatus('confirmed')).status).toBe(200);
    expect((await setStatus('cancelled')).status).toBe(200);
    const undone = await setStatus('confirmed');
    expect(undone.status).toBe(200);
    expect((undone.body as AppointmentResponse).status).toBe('confirmed');

    expect((await setStatus('cancelled')).status).toBe(200);
    const other = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot(at, 30, practitionerA));
    expect(other.status).toBe(201);
    const blocked = await setStatus('confirmed');
    expect(blocked.status).toBe(409);
    const still = await request(server)
      .get(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect((still.body as AppointmentResponse).status).toBe('cancelled');
  });

  it('reschedules an appointment with PATCH', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-05-01T09:00:00.000Z', 30, practitionerA));
    const id = (created.body as AppointmentResponse).id;

    const res = await request(server)
      .patch(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ scheduledAt: '2027-05-02T09:00:00.000Z' });

    expect(res.status).toBe(200);
    expect((res.body as AppointmentResponse).scheduledAt).toBe(
      '2027-05-02T09:00:00.000Z',
    );
  });

  describe('confirmed status', () => {
    const create = async (isoStart: string) =>
      (
        await request(server)
          .post(`/patients/${tenantA.patientId}/appointments`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send(slot(isoStart, 30, practitionerA))
          .expect(201)
      ).body as AppointmentResponse;
    const patch = async (id: string, body: object) =>
      (
        await request(server)
          .patch(`/appointments/${id}`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send(body)
          .expect(200)
      ).body as AppointmentResponse;

    it('confirms an appointment and keeps it occupying the slot', async () => {
      const created = await create('2029-06-01T09:00:00.000Z');
      expect((await patch(created.id, { status: 'confirmed' })).status).toBe(
        'confirmed',
      );
      const overlapping = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2029-06-01T09:15:00.000Z', 30, practitionerA));
      expect(overlapping.status).toBe(409);
    });

    it('goes back to scheduled when moved, even if the form resends confirmed', async () => {
      const created = await create('2029-06-02T09:00:00.000Z');
      await patch(created.id, { status: 'confirmed' });
      const moved = await patch(created.id, {
        scheduledAt: '2029-06-02T10:00:00.000Z',
        status: 'confirmed',
      });
      expect(moved.status).toBe('scheduled');
    });

    it('lets an explicit different status win over the move', async () => {
      const created = await create('2029-06-03T09:00:00.000Z');
      await patch(created.id, { status: 'confirmed' });
      const moved = await patch(created.id, {
        scheduledAt: '2029-06-03T10:00:00.000Z',
        status: 'completed',
      });
      expect(moved.status).toBe('completed');
    });

    // Fase 4 · «Ha llegado» y «En consulta», con un clic desde Inicio y Agenda.
    it('marks arrival and consultation, and both keep occupying the slot', async () => {
      const created = await create('2029-06-05T09:00:00.000Z');
      expect((await patch(created.id, { status: 'arrived' })).status).toBe(
        'arrived',
      );
      expect(
        (await patch(created.id, { status: 'in_consultation' })).status,
      ).toBe('in_consultation');
      const overlapping = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2029-06-05T09:15:00.000Z', 30, practitionerA));
      expect(overlapping.status).toBe(409);
      expect((await patch(created.id, { status: 'completed' })).status).toBe(
        'completed',
      );
    });

    it('rejects an unknown status', async () => {
      const created = await create('2029-06-06T09:00:00.000Z');
      const res = await request(server)
        .patch(`/appointments/${created.id}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: 'waiting' });
      expect(res.status).toBe(400);
    });

    it('stays confirmed when only notes, duration or the same time change', async () => {
      const created = await create('2029-06-04T09:00:00.000Z');
      await patch(created.id, { status: 'confirmed' });
      expect(
        (
          await patch(created.id, {
            notes: 'Trae informe',
            durationMinutes: 45,
          })
        ).status,
      ).toBe('confirmed');
      expect(
        (
          await patch(created.id, {
            scheduledAt: '2029-06-04T09:00:00.000Z',
            status: 'confirmed',
          })
        ).status,
      ).toBe('confirmed');
    });
  });

  // Regression: durationMinutes carried a class-property default (`= 30`)
  // on CreateAppointmentDto. UpdateAppointmentDto extends that via
  // PartialType, so class-transformer filled durationMinutes back in with
  // 30 on any PATCH that didn't explicitly send it — silently clobbering a
  // real, previously-set duration. Found by cancelling an appointment
  // (which only PATCHes { status }) through the real UI and watching its
  // duration revert from 45 to 30.
  it('does not reset durationMinutes to the create-time default on a status-only PATCH', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-05-10T09:00:00.000Z', 45, practitionerA));
    const id = (created.body as AppointmentResponse).id;
    expect((created.body as AppointmentResponse).durationMinutes).toBe(45);

    const res = await request(server)
      .patch(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'cancelled' });

    expect(res.status).toBe(200);
    expect((res.body as AppointmentResponse).durationMinutes).toBe(45);
    expect((res.body as AppointmentResponse).status).toBe('cancelled');
  });

  // tokenA es el admin del propio tenantA — el límite de roles (solo
  // admin/recepcion) se cubre en roles.e2e-spec.ts; esto solo confirma el
  // efecto real del soft delete, igual que para pacientes/consultas.
  it('soft-deletes an appointment: it disappears from GET by id and from the list', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-06-01T09:00:00.000Z', 30, practitionerA));
    const id = (created.body as AppointmentResponse).id;

    const del = await request(server)
      .delete(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(del.status).toBe(204);

    const getAfterDelete = await request(server)
      .get(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(getAfterDelete.status).toBe(404);

    const list = await request(server)
      .get('/appointments?pageSize=100')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(
      (list.body as PaginatedAppointments).data.map((a) => a.id),
    ).not.toContain(id);

    // La hora que deja libre se puede volver a dar.
    const rebooked = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-06-01T09:00:00.000Z', 30, practitionerA));
    expect(rebooked.status).toBe(201);
  });

  // Fase 4 · detalle de la cita: quién atiende, aunque quien mira no tenga
  // la lista de profesionales (un profesional no la recibe).
  it('GET by id includes the practitioner name', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-07-02T09:00:00.000Z', 30, practitionerA));
    expect(created.status).toBe(201);
    const id = (created.body as AppointmentResponse).id;

    const res = await request(server)
      .get(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    const body = res.body as AppointmentResponse & {
      practitionerName: string | null;
      patientName: string | null;
    };
    expect(body.id).toBe(id);
    expect(body.practitionerName).toBeTruthy();
    expect(body.patientName).toBeTruthy();
  });

  // Fase 4 · aviso «Citas sin cerrar»: pasaron en los últimos 30 días y siguen
  // pendientes.
  describe('unclosed appointments', () => {
    // Un día laborable de hace `days` días o algo antes, a esa hora UTC. Dos
    // `days` distintos pueden dar el mismo día (el fin de semana retrocede al
    // viernes): cada prueba usa su propia hora para el mismo profesional.
    const past = (days: number, hhmm: string) => {
      const day = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      while ([0, 6].includes(day.getUTCDay())) {
        day.setUTCDate(day.getUTCDate() - 1);
      }
      return `${day.toISOString().slice(0, 10)}T${hhmm}:00.000Z`;
    };
    interface UnclosedResponse {
      total: number;
      data: {
        id: string;
        status: string;
        patientName: string | null;
        practitionerName: string | null;
      }[];
    }
    const book = async (isoStart: string, practitionerId: string) =>
      (
        await request(server)
          .post(`/patients/${tenantA.patientId}/appointments`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send(slot(isoStart, 30, practitionerId))
          .expect(201)
      ).body as AppointmentResponse;
    const setStatus = (id: string, status: string) =>
      request(server)
        .patch(`/appointments/${id}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status })
        .expect(200);
    const unclosed = async (token: string, query = '') =>
      (
        await request(server)
          .get(`/appointments/unclosed${query}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200)
      ).body as UnclosedResponse;

    it('lists past appointments still pending or with the patient in, and nothing else', async () => {
      const pending = await book(past(3, '09:00'), practitionerA);
      const arrived = await book(past(3, '10:00'), practitionerA);
      await setStatus(arrived.id, 'arrived');
      const done = await book(past(3, '11:00'), practitionerA);
      await setStatus(done.id, 'completed');
      const noShow = await book(past(3, '12:00'), practitionerA);
      await setStatus(noShow.id, 'no_show');
      const cancelled = await book(past(3, '13:00'), practitionerA);
      await setStatus(cancelled.id, 'cancelled');
      const future = await book('2031-03-03T09:00:00.000Z', practitionerA);

      const body = await unclosed(tokenA);
      const ids = body.data.map((a) => a.id);
      expect(ids).toEqual(expect.arrayContaining([pending.id, arrived.id]));
      for (const id of [done.id, noShow.id, cancelled.id, future.id]) {
        expect(ids).not.toContain(id);
      }
      expect(body.total).toBeGreaterThanOrEqual(2);
      const row = body.data.find((a) => a.id === pending.id);
      expect(row?.patientName).toBeTruthy();
      expect(row?.practitionerName).toBeTruthy();

      // Otra clínica no ve ninguna.
      const other = await unclosed(tokenB);
      expect(other.data.map((a) => a.id)).not.toContain(pending.id);
    });

    it('leaves out the ones older than 30 days, also from the total', async () => {
      const before = (await unclosed(tokenA)).total;
      const recent = await book(past(20, '09:00'), practitionerA);
      const old = await book(past(31, '09:00'), practitionerA);

      const body = await unclosed(tokenA);
      const ids = body.data.map((a) => a.id);
      expect(ids).toContain(recent.id);
      expect(ids).not.toContain(old.id);
      expect(body.total).toBe(before + 1);
    });

    it('shows a profesional only their own', async () => {
      const mine = await book(past(10, '09:00'), practitionerA2);
      const theirs = await book(past(10, '09:00'), practitionerA);
      const login = await request(server)
        .post('/auth/login')
        .send({
          identifier: (
            await owner.query<{ email: string }>(
              'SELECT email FROM iam.users WHERE id = $1',
              [practitionerA2],
            )
          ).rows[0].email,
          password: SECOND_PRACTITIONER_PASSWORD,
        });
      const token = (login.body as LoginResponse).accessToken;
      expect(token).toBeDefined();
      const ids = (await unclosed(token)).data.map((a) => a.id);
      expect(ids).toContain(mine.id);
      expect(ids).not.toContain(theirs.id);

      // Tampoco pidiendo las de otro.
      const asked = await unclosed(token, `?practitionerId=${practitionerA}`);
      const askedIds = asked.data.map((a) => a.id);
      expect(askedIds).toContain(mine.id);
      expect(askedIds).not.toContain(theirs.id);
    });

    it('narrows an admin to one practitioner, also in the total', async () => {
      // A otra hora que la prueba anterior: los miércoles, «hace 10 días» cae
      // en domingo y retrocede al mismo viernes que «hace 12 días», y la
      // segunda cita chocaba con la primera (409).
      const mine = await book(past(12, '10:00'), practitionerA);
      const theirs = await book(past(12, '10:00'), practitionerA2);
      const all = await unclosed(tokenA);
      const body = await unclosed(tokenA, `?practitionerId=${practitionerA}`);
      const ids = body.data.map((a) => a.id);
      expect(ids).toContain(mine.id);
      expect(ids).not.toContain(theirs.id);
      expect(body.total).toBeLessThan(all.total);

      await request(server)
        .get('/appointments/unclosed?practitionerId=nadie')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(400);
    });
  });

  it('hides an appointment from a different tenant on GET by id', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/appointments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(slot('2027-07-01T09:00:00.000Z', 30, practitionerA));
    const id = (created.body as AppointmentResponse).id;

    const asOther = await request(server)
      .get(`/appointments/${id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(asOther.status).toBe(404);
  });

  it('filters the agenda by date range', async () => {
    const res = await request(server)
      .get(
        '/appointments?from=2030-01-01T00:00:00.000Z&to=2030-01-02T00:00:00.000Z',
      )
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect((res.body as PaginatedAppointments).data).toHaveLength(0);
  });

  it('filters the agenda by practitionerId', async () => {
    const res = await request(server)
      .get(`/appointments?practitionerId=${practitionerA}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const body = res.body as PaginatedAppointments;
    expect(body.data.every((a) => a.practitionerId === practitionerA)).toBe(
      true,
    );
    expect(body.data.length).toBeGreaterThan(0);
  });

  it('filters the agenda by patientId', async () => {
    const res = await request(server)
      .get(`/appointments?patientId=${tenantA.patientId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const body = res.body as PaginatedAppointments;
    expect(body.data.every((a) => a.patientId === tenantA.patientId)).toBe(
      true,
    );
    expect(body.data.length).toBeGreaterThan(0);
  });

  it("never lists tenant A's appointments through tenant B credentials", async () => {
    const res = await request(server)
      .get('/appointments')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(200);
    const body = res.body as PaginatedAppointments;
    expect(body.data.every((a) => a.tenantId === tenantB.id)).toBe(true);
  });

  describe('listing: patientName and stable paging', () => {
    it('includes patientName and returns null for a soft-deleted patient', async () => {
      const second = await request(server)
        .post('/patients')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          firstName: 'Borrada',
          lastName: 'Lógica',
          documentId: `BL-${Date.now()}`.slice(0, 20),
          dateOfBirth: '1991-04-04',
          phone: '+34600000077',
        });
      const deletedPatientId = (second.body as PatientResponse).id;

      const live = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2031-02-01T09:00:00.000Z', 30, practitionerA));
      const gone = await request(server)
        .post(`/patients/${deletedPatientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2031-02-01T10:00:00.000Z', 30, practitionerA));
      expect(live.status).toBe(201);
      expect(gone.status).toBe(201);

      const del = await request(server)
        .delete(`/patients/${deletedPatientId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(del.status).toBe(204);

      const res = await request(server)
        .get(
          '/appointments?from=2031-02-01T00:00:00.000Z&to=2031-02-01T23:59:59.999Z',
        )
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      const byId = new Map(
        (
          res.body as {
            data: { id: string; patientName: string | null }[];
          }
        ).data.map((a) => [a.id, a.patientName]),
      );
      expect(byId.get((live.body as AppointmentResponse).id)).toBe(
        tenantA.patientName,
      );
      expect(byId.get((gone.body as AppointmentResponse).id)).toBeNull();
    });

    it('lists appointments at the same time exactly once across small pages', async () => {
      const created = [
        slot('2031-03-01T09:00:00.000Z', 30, practitionerA),
        slot('2031-03-01T09:00:00.000Z', 30, practitionerA2),
        slot('2031-03-01T10:00:00.000Z', 30, practitionerA),
        slot('2031-03-01T10:00:00.000Z', 30, practitionerA2),
      ];
      const ids: string[] = [];
      for (const body of created) {
        const res = await request(server)
          .post(`/patients/${tenantA.patientId}/appointments`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send(body);
        expect(res.status).toBe(201);
        ids.push((res.body as AppointmentResponse).id);
      }

      const seen: string[] = [];
      for (let page = 1; page <= 4; page++) {
        const res = await request(server)
          .get(
            `/appointments?from=2031-03-01T00:00:00.000Z&to=2031-03-01T23:59:59.999Z&pageSize=1&page=${page}`,
          )
          .set('Authorization', `Bearer ${tokenA}`);
        expect(res.status).toBe(200);
        const body = res.body as PaginatedAppointments;
        expect(body.total).toBe(4);
        seen.push(...body.data.map((a) => a.id));
      }
      expect(seen).toHaveLength(4);
      expect([...seen].sort()).toEqual([...ids].sort());
    });

    // Ficha del paciente (fase 3): «Pasadas» muestra las más recientes
    // primero, y con order=desc la primera página son esas, no las más
    // antiguas.
    it('order=desc lists the most recent first, same paging', async () => {
      const times = [
        '2031-04-01T09:00:00.000Z',
        '2031-04-02T09:00:00.000Z',
        '2031-04-03T09:00:00.000Z',
      ];
      for (const at of times) {
        const res = await request(server)
          .post(`/patients/${tenantA.patientId}/appointments`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send(slot(at, 30, practitionerA));
        expect(res.status).toBe(201);
      }
      const list = (order?: string) =>
        request(server)
          .get(
            `/appointments?patientId=${tenantA.patientId}&from=2031-04-01T00:00:00.000Z&to=2031-04-03T23:59:59.999Z&pageSize=2${order ? `&order=${order}` : ''}`,
          )
          .set('Authorization', `Bearer ${tokenA}`);
      const startsOf = (res: { body: unknown }) =>
        (res.body as PaginatedAppointments).data.map((a) => a.scheduledAt);

      const desc = await list('desc');
      expect(desc.status).toBe(200);
      expect(startsOf(desc)).toEqual([times[2], times[1]]);
      // Sin order, como siempre: de la más antigua a la más reciente.
      expect(startsOf(await list())).toEqual([times[0], times[1]]);
      expect((await list('sideways')).status).toBe(400);
    });
  });

  // These come last on purpose: createTestTenants({ openAllHours: true })
  // seeds tenantA wide open (00:00-23:59, every weekday) so every test
  // above can pick an arbitrary timestamp without also having to think
  // about clinic hours. These narrow one specific day each and don't
  // restore it afterwards — every test above this point already ran
  // against its own date, so nothing later depends on the wide-open state.
  describe('clinic hours validation', () => {
    it('rejects creating an appointment outside the clinic hours configured for that day', async () => {
      const current = await request(server)
        .get('/settings/schedule')
        .set('Authorization', `Bearer ${tokenA}`);
      const days = (current.body as ScheduleResponse).days;
      // 2027-09-01 is a Wednesday (weekday 2, Monday=0).
      const narrowed = days.map((d) =>
        d.weekday === 2
          ? { ...d, slots: [{ startTime: '09:00', endTime: '13:00' }] }
          : d,
      );
      const patched = await request(server)
        .patch('/settings/schedule')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ days: narrowed });
      expect(patched.status).toBe(200);

      // 14:00 UTC is 16:00 in Madrid (CEST in September) — outside the
      // 09:00-13:00 tramo just configured.
      const outside = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2027-09-01T14:00:00.000Z', 30, practitionerA));
      expect(outside.status).toBe(400);

      // 08:00 UTC is 10:00 in Madrid — inside that same tramo.
      const inside = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2027-09-01T08:00:00.000Z', 30, practitionerA));
      expect(inside.status).toBe(201);

      // 11:00 UTC is 13:00 in Madrid — exactly the tramo's closing time.
      // Only the *start* has to fall within the tramo, so a cita starting
      // right at closing (and running past it) is allowed.
      const atClosing = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2027-09-01T11:00:00.000Z', 30, practitionerA));
      expect(atClosing.status).toBe(201);

      // 11:10 UTC is 13:10 in Madrid — starting after closing is still
      // rejected even though it's only 10 minutes past.
      const pastClosing = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2027-09-01T11:10:00.000Z', 30, practitionerA));
      expect(pastClosing.status).toBe(400);
    });

    it('rejects creating an appointment on a day the clinic has no configured hours at all', async () => {
      const current = await request(server)
        .get('/settings/schedule')
        .set('Authorization', `Bearer ${tokenA}`);
      const days = (current.body as ScheduleResponse).days;
      // 2027-09-05 is a Sunday (weekday 6) — close it entirely.
      const closed = days.map((d) =>
        d.weekday === 6 ? { ...d, slots: [] } : d,
      );
      const patched = await request(server)
        .patch('/settings/schedule')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ days: closed });
      expect(patched.status).toBe(200);

      const res = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2027-09-05T10:00:00.000Z', 30, practitionerA));
      expect(res.status).toBe(400);
    });

    it('rejects rescheduling an appointment to a time outside the clinic hours', async () => {
      // Different practitioner than the tests above, same already-narrowed
      // Wednesday tramo (09:00-13:00) — avoids a 409 from double-booking
      // practitionerA and isolates this to the clinic-hours check alone.
      const created = await request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(slot('2027-09-01T08:00:00.000Z', 30, practitionerA2));
      expect(created.status).toBe(201);
      const id = (created.body as AppointmentResponse).id;

      const res = await request(server)
        .patch(`/appointments/${id}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ scheduledAt: '2027-09-01T14:00:00.000Z' });
      expect(res.status).toBe(400);
    });
  });
});
