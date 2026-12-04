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

const PASSWORD = 'DefaultsTest-Password1!';
const ROUTE = '/settings/appointment-defaults';

describe('Duraciones de las citas (Configuración)', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let adminToken: string;
  let recepcionToken: string;
  let superadminToken: string;
  const superadminEmail = `defaults-superadmin-${Date.now()}@rls-test.local`;

  async function login(identifier: string, password: string): Promise<string> {
    const res = await request(server)
      .post('/auth/login')
      .send({ identifier, password });
    return (res.body as { accessToken: string }).accessToken;
  }
  const read = (token: string, route = ROUTE) =>
    request(server).get(route).set('Authorization', `Bearer ${token}`);
  const write = (token: string, body: object, route = ROUTE) =>
    request(server)
      .patch(route)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner);
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const recepcionEmail = `defaults-recepcion-${Date.now()}@rls-test.local`;
    await owner.query(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
       VALUES ($1, $2, $4, 'recepcion', 'Defaults', 'Recepcion'),
              (NULL, $3, $4, 'superadmin', 'Defaults', 'Superadmin')`,
      [tenantA.id, recepcionEmail, superadminEmail, hash],
    );
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    adminToken = await login(tenantA.userEmail, tenantA.userPassword);
    recepcionToken = await login(recepcionEmail, PASSWORD);
    superadminToken = await login(superadminEmail, PASSWORD);
  }, 30000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner.query(`DELETE FROM iam.users WHERE email = $1`, [
      superadminEmail,
    ]);
    await owner.end();
  });

  it('empieza con 15, 30, 45 y 60, y recepción las lee pero no las cambia', async () => {
    const res = await read(recepcionToken);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      defaultDurationMinutes: 30,
      durationOptions: [15, 30, 45, 60],
    });
    const denied = await write(recepcionToken, {
      defaultDurationMinutes: 20,
      durationOptions: [20],
    });
    expect(denied.status).toBe(403);
  });

  it('guarda las de la clínica ordenadas, sin tocar las de otra', async () => {
    const res = await write(adminToken, {
      defaultDurationMinutes: 20,
      durationOptions: [40, 10, 20],
    });
    expect(res.status).toBe(200);
    const expected = {
      defaultDurationMinutes: 20,
      durationOptions: [10, 20, 40],
    };
    expect(res.body).toEqual(expected);
    expect((await read(recepcionToken)).body).toEqual(expected);

    const other = await read(
      superadminToken,
      `/platform/tenants/${tenantB.id}/appointment-defaults`,
    );
    expect(other.body).toEqual({
      tenantName: tenantB.name,
      defaultDurationMinutes: 30,
      durationOptions: [15, 30, 45, 60],
    });
  });

  it.each([
    ['vacía', { defaultDurationMinutes: 30, durationOptions: [] }],
    ['repetida', { defaultDurationMinutes: 30, durationOptions: [30, 30] }],
    [
      'fuera de rango',
      { defaultDurationMinutes: 30, durationOptions: [4, 30] },
    ],
    [
      'sin la de por defecto',
      { defaultDurationMinutes: 30, durationOptions: [15, 45] },
    ],
    [
      'demasiado larga',
      {
        defaultDurationMinutes: 5,
        durationOptions: [5, 10, 15, 20, 25, 30, 35, 40, 45],
      },
    ],
  ])('rechaza una lista %s', async (_case, body) => {
    expect((await write(adminToken, body)).status).toBe(400);
  });

  it('sin lista conserva la que hay y le añade la nueva por defecto', async () => {
    const res = await write(
      superadminToken,
      { defaultDurationMinutes: 25 },
      `/platform/tenants/${tenantB.id}/appointment-defaults`,
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      tenantName: tenantB.name,
      defaultDurationMinutes: 25,
      durationOptions: [15, 25, 30, 45, 60],
    });
  });
});
