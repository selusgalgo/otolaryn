import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import request from 'supertest';
import { AccessLogPurgeService } from '../../src/access-log/access-log-purge.service';
import { createTestApp } from '../rls/support/app';
import {
  createTestTenants,
  destroyTestTenants,
  TestTenant,
} from '../rls/support/fixtures';
import { appPool, ownerPool } from '../rls/support/pools';

const PASSWORD = 'Registro-Accesos-1!';

interface Row {
  userId: string;
  userName: string;
  userRole: string;
  patientId: string;
  patientName: string | null;
  clinicalEntryId: string | null;
  action: string;
  detail: string | null;
}
interface Page {
  data: Row[];
  total: number;
}

function sub(token: string): string {
  return (
    JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
    ) as { sub: string }
  ).sub;
}

describe('Registro de accesos', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let appRole: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let admin: string;
  let manager: string;
  let doctor: string;
  let reception: string;
  let adminB: string;
  let entryId: string;

  const call = (path: string, token: string) =>
    request(server).get(path).set('Authorization', `Bearer ${token}`);
  const log = async (query: string, token = manager) =>
    (await call(`/access-log${query}`, token).expect(200)).body as Page;
  const asOwner = async (sql: string, params: unknown[]) => {
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      const result = await client.query(sql, params);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  };

  beforeAll(async () => {
    owner = ownerPool();
    appRole = appPool(2);
    [tenantA, tenantB] = await createTestTenants(owner, { openAllHours: true });
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const run = Date.now();
    const addUser = async (name: string, role: string) => {
      const email = `${name}-${run}@rls-test.local`;
      await owner.query(
        `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, 'Accesos')`,
        [tenantA.id, email, hash, role, name],
      );
      return email;
    };
    const emails = {
      manager: await addUser('gestora', 'admin'),
      doctor: await addUser('doctora', 'profesional'),
      reception: await addUser('recepcion', 'recepcion'),
    };
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    const login = async (identifier: string, password = PASSWORD) =>
      (
        (
          await request(server)
            .post('/auth/login')
            .send({ identifier, password })
            .expect(200)
        ).body as { accessToken: string }
      ).accessToken;
    admin = await login(tenantA.userEmail, tenantA.userPassword);
    adminB = await login(tenantB.userEmail, tenantB.userPassword);
    manager = await login(emails.manager);
    doctor = await login(emails.doctor);
    reception = await login(emails.reception);

    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${doctor}`)
      .send({
        chiefComplaint: 'Otalgia',
        treatment: 'Gotas óticas cada 8 horas',
        practitionerId: sub(doctor),
      })
      .expect(201);
    entryId = (created.body as { id: string }).id;
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await appRole?.end();
    if (tenantA) await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner?.end();
  });

  it('solo el administrador, pase o no consulta, lo consulta', async () => {
    await request(server).get('/access-log').expect(401);
    await call('/access-log', doctor).expect(403);
    await call('/access-log', reception).expect(403);
    await call('/access-log', admin).expect(200);
    await call('/access-log', manager).expect(200);
  });

  it('apunta quién abre la ficha, una vez aunque la vuelva a abrir enseguida', async () => {
    await call(`/patients/${tenantA.patientId}`, doctor).expect(200);
    await call(`/patients/${tenantA.patientId}`, doctor).expect(200);
    await call(`/patients/${tenantA.patientId}`, reception).expect(200);

    const page = await log(`?patientId=${tenantA.patientId}`);
    const fichas = page.data.filter((r) => r.action === 'ficha');
    expect(fichas.filter((r) => r.userId === sub(doctor))).toHaveLength(1);
    expect(fichas.filter((r) => r.userId === sub(reception))).toHaveLength(1);
    expect(fichas[0]).toMatchObject({
      patientId: tenantA.patientId,
      patientName: tenantA.patientName,
      clinicalEntryId: null,
      detail: null,
    });
    const doctorRow = fichas.find((r) => r.userId === sub(doctor));
    expect(doctorRow).toMatchObject({
      userName: 'doctora Accesos',
      userRole: 'profesional',
    });
  });

  it('apunta la consulta abierta y cada PDF descargado', async () => {
    await call(`/clinical-entries/${entryId}`, reception).expect(200);
    await call(`/clinical-entries/${entryId}/treatment-pdf`, reception).expect(
      200,
    );
    await call(`/patients/${tenantA.patientId}/pdf`, doctor).expect(200);
    await call(`/patients/${tenantA.patientId}/pdf`, doctor).expect(200);

    const mine = await log(`?userId=${sub(reception)}`);
    expect(mine.data.every((r) => r.userId === sub(reception))).toBe(true);
    expect(mine.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'consulta',
          clinicalEntryId: entryId,
          detail: null,
        }),
        expect.objectContaining({
          action: 'pdf',
          detail: 'tratamiento',
          clinicalEntryId: entryId,
        }),
      ]),
    );
    const doctorPdfs = (await log(`?userId=${sub(doctor)}`)).data.filter(
      (r) => r.action === 'pdf' && r.detail === 'ficha',
    );
    expect(doctorPdfs).toHaveLength(2);
  });

  it('una lectura que falla no deja rastro', async () => {
    const before = (await log(`?userId=${sub(doctor)}`)).total;
    await call('/patients/00000000-0000-4000-8000-000000000000', doctor).expect(
      404,
    );
    expect((await log(`?userId=${sub(doctor)}`)).total).toBe(before);
  });

  it('cada clínica ve solo el suyo', async () => {
    const other = await log('', adminB);
    expect(other.data.some((r) => r.patientId === tenantA.patientId)).toBe(
      false,
    );
    expect((await log('')).total).toBeGreaterThan(0);
  });

  it('la aplicación no puede cambiarlo ni borrarlo', async () => {
    const client = await appRole.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      await client.query('SAVEPOINT s');
      await expect(
        client.query('DELETE FROM public.access_log'),
      ).rejects.toThrow(/permission denied/);
      await client.query('ROLLBACK TO SAVEPOINT s');
      await expect(
        client.query(`UPDATE public.access_log SET user_name = 'otro'`),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('borra solo lo que pasa de 5 años', async () => {
    await asOwner(
      `INSERT INTO public.access_log
         (tenant_id, occurred_at, user_id, user_name, user_role, patient_id, action)
       VALUES ($1, now() - interval '5 years 1 day', $2, 'Antiguo', 'admin', $3, 'ficha')`,
      [tenantA.id, sub(manager), tenantA.patientId],
    );
    const before = await log(`?userId=${sub(manager)}`);
    expect(before.data.map((r) => r.userName)).toContain('Antiguo');
    const total = (await log('')).total;

    const purged = await app.get(AccessLogPurgeService).purgeExpired();

    expect(purged).toBeGreaterThanOrEqual(1);
    const after = await log(`?userId=${sub(manager)}`);
    expect(after.data.map((r) => r.userName)).not.toContain('Antiguo');
    expect((await log('')).total).toBe(total - 1);
  });
});
