import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import request from 'supertest';
import { createTestApp } from '../rls/support/app';
import {
  createTestTenants,
  destroyTestTenants,
  TestTenant,
} from '../rls/support/fixtures';
import { ownerPool } from '../rls/support/pools';

// La columna «Próxima cita» de la lista de pacientes: mismas reglas que la
// agenda. Administración y Recepción ven la de cualquiera; cada profesional,
// solo las suyas, y ninguna si no tiene acceso a la Agenda.

const PASSWORD = 'Next-Appt-Passw0rd1!';
const HOUR = 3_600_000;

interface ListedPatient {
  id: string;
  nextAppointment?: { id: string; scheduledAt: string } | null;
}

describe('Pacientes — próxima cita en la lista', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenant: TestTenant;
  let otherTenant: TestTenant;

  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  async function insertUser(
    role: 'admin' | 'profesional' | 'recepcion',
    tag: string,
    { staffFunction = null as 'profesional' | null, agendaAccess = true } = {},
  ) {
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const email = `next-${tag}-${Date.now()}@rls-test.local`;
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, staff_function, agenda_access, first_name, last_name)
       VALUES ($1, $2, $3, $4, $5, $6, 'Próxima', $7) RETURNING id`,
      [tenant.id, email, hash, role, staffFunction, agendaAccess, tag],
    );
    const res = await request(server)
      .post('/auth/login')
      .send({ identifier: email, password: PASSWORD });
    tokens[tag] = (res.body as { accessToken: string }).accessToken;
    ids[tag] = rows[0].id;
  }

  // Con el tenant puesto: la tabla tiene FORCE ROW LEVEL SECURITY.
  async function query<T extends object>(sql: string, params: unknown[]) {
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      const { rows } = await client.query<T>(sql, params);
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async function insertAppointment(
    practitionerTag: string,
    hoursFromNow: number,
    status = 'scheduled',
  ): Promise<string> {
    const rows = await query<{ id: string }>(
      `INSERT INTO public.appointments (tenant_id, patient_id, practitioner_id, scheduled_at, duration_minutes, status)
       VALUES ($1, $2, $3, $4, 30, $5) RETURNING id`,
      [
        tenant.id,
        tenant.patientId,
        ids[practitionerTag],
        new Date(Date.now() + hoursFromNow * HOUR),
        status,
      ],
    );
    return rows[0].id;
  }

  async function listed(tag: string, query = '?withNextAppointment=true') {
    const res = await request(server)
      .get(`/patients${query}`)
      .set({ Authorization: `Bearer ${tokens[tag]}` });
    expect(res.status).toBe(200);
    const { data } = res.body as { data: ListedPatient[] };
    return data.find((p) => p.id === tenant.patientId);
  }

  beforeAll(async () => {
    owner = ownerPool();
    [tenant, otherTenant] = await createTestTenants(owner);
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    await insertUser('profesional', 'profesional');
    await insertUser('profesional', 'sin-agenda', { agendaAccess: false });
    await insertUser('admin', 'admin-consulta', {
      staffFunction: 'profesional',
    });
    await insertUser('admin', 'admin-sin');
    await insertUser('recepcion', 'recepcion');
  });

  beforeEach(async () => {
    await query('DELETE FROM public.appointments WHERE tenant_id = $1', [
      tenant.id,
    ]);
  });

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenant, otherTenant]);
    await owner.end();
  });

  it('es la primera pendiente por venir: ni pasadas, ni canceladas, ni acudidas', async () => {
    await insertAppointment('profesional', -24);
    await insertAppointment('profesional', 1, 'cancelled');
    await insertAppointment('profesional', 2, 'completed');
    await insertAppointment('profesional', 72);
    const expected = await insertAppointment('profesional', 48, 'confirmed');

    expect((await listed('recepcion'))?.nextAppointment?.id).toBe(expected);
  });

  it('sin citas por venir es null', async () => {
    await insertAppointment('profesional', -24);
    expect((await listed('recepcion'))?.nextAppointment).toBeNull();
  });

  it('solo se calcula cuando se pide', async () => {
    await insertAppointment('profesional', 24);
    expect(await listed('recepcion', '')).not.toHaveProperty('nextAppointment');
  });

  it.each(['admin-consulta', 'admin-sin', 'recepcion'])(
    '%s ve la de cualquier profesional',
    async (tag) => {
      const expected = await insertAppointment('profesional', 24);
      expect((await listed(tag))?.nextAppointment?.id).toBe(expected);
    },
  );

  it('cada profesional ve la suya, no la anterior de otra persona', async () => {
    await insertAppointment('admin-consulta', 24);
    const own = await insertAppointment('profesional', 48);
    expect((await listed('profesional'))?.nextAppointment?.id).toBe(own);
  });

  it('sin acceso a la Agenda no se ve ninguna, ni la propia', async () => {
    await insertAppointment('sin-agenda', 24);
    expect((await listed('sin-agenda'))?.nextAppointment).toBeNull();
  });
});
