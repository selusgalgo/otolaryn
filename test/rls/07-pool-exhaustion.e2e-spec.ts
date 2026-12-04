// Cada petición de clínica retiene una conexión durante su transacción. Si
// además pide otra al mismo pool, con tantas peticiones a la vez como
// conexiones todas esperan a que otra suelte la suya y la API se queda
// parada, también para quien intenta entrar. Aquí se lanzan bastantes más
// peticiones que conexiones en las rutas que leen o escriben tablas de `iam`.
process.env.DB_POOL_MAX = '2';

import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { Pool } from 'pg';
import { createTestApp } from './support/app';
import { ownerPool } from './support/pools';
import {
  createTestTenants,
  destroyTestTenants,
  TestTenant,
} from './support/fixtures';

const CONCURRENT = 10;

describe('Más peticiones a la vez que conexiones a la base de datos', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let token: string;
  let practitionerId: string;

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner, {
      openAllHours: true,
    });
    const { rows } = await owner.query<{ id: string }>(
      'SELECT id FROM iam.users WHERE email = $1',
      [tenantA.userEmail],
    );
    practitionerId = rows[0].id;

    app = await createTestApp();
    server = app.getHttpServer() as Server;
    const login = await request(server)
      .post('/auth/login')
      .send({ identifier: tenantA.userEmail, password: tenantA.userPassword });
    token = (login.body as { accessToken: string }).accessToken;
    expect(token).toBeDefined();
  }, 30000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner.end();
  });

  async function atOnce(
    send: (index: number) => PromiseLike<Response>,
  ): Promise<number[]> {
    const responses = await Promise.all(
      Array.from({ length: CONCURRENT }, (_, i) => send(i)),
    );
    return [...new Set(responses.map((r) => r.status))];
  }

  async function expectLoginStillWorks() {
    const login = await request(server)
      .post('/auth/login')
      .send({ identifier: tenantA.userEmail, password: tenantA.userPassword });
    expect(login.status).toBe(200);
  }

  it('imprime varias fichas a la vez', async () => {
    const statuses = await atOnce(() =>
      request(server)
        .get(`/patients/${tenantA.patientId}/pdf`)
        .set('Authorization', `Bearer ${token}`),
    );
    expect(statuses).toEqual([200]);
    await expectLoginStillWorks();
  }, 30000);

  it('guarda varias citas a la vez', async () => {
    const statuses = await atOnce((i) =>
      request(server)
        .post(`/patients/${tenantA.patientId}/appointments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          practitionerId,
          scheduledAt: `2031-03-${String(10 + i).padStart(2, '0')}T11:00:00Z`,
          notes: 'Revisión',
        }),
    );
    expect(statuses).toEqual([201]);
    await expectLoginStillWorks();
  }, 30000);

  it('lee varias veces los campos de consulta a la vez', async () => {
    const statuses = await atOnce(() =>
      request(server)
        .post('/clinical-entries/import/preview')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from('HISTORIA;FECHA\n1;2026-01-02\n'), 'c.csv'),
    );
    expect(statuses).toEqual([201]);
    await expectLoginStillWorks();
  }, 30000);

  it('guarda varias veces la configuración a la vez', async () => {
    const statuses = await atOnce((i) =>
      i % 2 === 0
        ? request(server)
            .patch('/settings/appointment-defaults')
            .set('Authorization', `Bearer ${token}`)
            .send({ defaultDurationMinutes: 30, durationOptions: [15, 30] })
        : request(server)
            .patch('/settings/device-lock')
            .set('Authorization', `Bearer ${token}`)
            .send({ enabled: false }),
    );
    expect(statuses).toEqual([200]);
    await expectLoginStillWorks();
  }, 30000);
});
