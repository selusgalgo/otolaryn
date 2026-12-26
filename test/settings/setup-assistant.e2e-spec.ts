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

const PASSWORD = 'Asistente-Config-1!';

interface State {
  milestones: {
    key: string;
    status: string;
    items: { key: string; done: boolean; hint?: string }[];
  }[];
  assistant: { status: string | null; confirmedSteps: string[] };
}

const morning = Array.from({ length: 7 }, (_, weekday) => ({
  weekday,
  slots: weekday < 5 ? [{ startTime: '09:00', endTime: '14:00' }] : [],
}));

describe('Asistente de configuración', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  // Clínicas que ya existían antes del asistente.
  let tenants: TestTenant[] = [];
  let superadminEmail: string;
  let admin: string;
  let existingAdmin: string;
  let doctor: string;
  let reception: string;

  const call = (
    method: 'get' | 'patch' | 'post',
    path: string,
    token: string,
  ) => request(server)[method](path).set('Authorization', `Bearer ${token}`);
  const status = async (token: string) =>
    (await call('get', '/settings/setup-status', token).expect(200))
      .body as State;
  const update = async (token: string, body: object) =>
    (
      await call('patch', '/settings/setup-status/assistant', token)
        .send(body)
        .expect(200)
    ).body as State;
  const hours = (state: State) =>
    state.milestones[0].items.find((i) => i.key === 'clinic-hours')!;

  beforeAll(async () => {
    owner = ownerPool();
    tenants = await createTestTenants(owner);
    const [existing] = tenants;
    const run = Date.now();
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    superadminEmail = `asistente-superadmin-${run}@rls-test.local`;
    await owner.query(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
       VALUES (NULL, $1, $2, 'superadmin', 'Asistente', 'Superadmin')`,
      [superadminEmail, hash],
    );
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
    existingAdmin = await login(existing.userEmail, existing.userPassword);

    const adminEmail = `asistente-admin-${run}@rls-test.local`;
    const created = (
      await call('post', '/platform/tenants', await login(superadminEmail))
        .send({
          name: `Clínica nueva ${run}`,
          adminEmail,
          adminFirstName: 'Nora',
          adminLastName: 'Nueva',
          adminPassword: PASSWORD,
        })
        .expect(201)
    ).body as { id: string };
    // Para que se limpie al terminar como las demás de prueba.
    tenants.push({ ...existing, id: created.id });
    for (const [name, role] of [
      ['doctora', 'profesional'],
      ['recepcion', 'recepcion'],
    ]) {
      await owner.query(
        `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, 'Asistente')`,
        [
          created.id,
          `asistente-${name}-${run}@rls-test.local`,
          hash,
          role,
          name,
        ],
      );
    }
    admin = await login(adminEmail);
    doctor = await login(`asistente-doctora-${run}@rls-test.local`);
    reception = await login(`asistente-recepcion-${run}@rls-test.local`);
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await destroyTestTenants(owner, tenants);
    await owner.query(`DELETE FROM iam.users WHERE email = $1`, [
      superadminEmail,
    ]);
    await owner.end();
  });

  it('solo lo cambia el administrador, y solo con pasos que existen', async () => {
    const path = '/settings/setup-status/assistant';
    await request(server).patch(path).send({ status: 'later' }).expect(401);
    for (const token of [doctor, reception])
      await call('patch', path, token).send({ status: 'later' }).expect(403);
    await call('patch', path, admin).send({ confirmedStep: 'x' }).expect(400);
    await call('patch', path, admin).send({ status: 'pending' }).expect(400);
    expect((await status(admin)).assistant).toEqual({
      status: 'pending',
      confirmedSteps: [],
    });
  });

  it('el horario de serie de una clínica nueva no está hecho hasta que se guarda, también desde Configuración', async () => {
    const before = hours(await status(admin));
    expect(before.done).toBe(false);
    expect(before.hint).toMatch(/de serie/);
    await call('patch', '/settings/schedule', admin)
      .send({ days: morning })
      .expect(200);
    const after = await status(admin);
    expect(hours(after).done).toBe(true);
    expect(after.assistant.confirmedSteps).toEqual(['hours']);
  });

  it('guarda cada paso una vez y no reabre un asistente terminado', async () => {
    await update(admin, { confirmedStep: 'clinic' });
    let state = await update(admin, {
      confirmedStep: 'clinic',
      status: 'later',
    });
    expect(state.assistant).toEqual({
      status: 'later',
      confirmedSteps: ['hours', 'clinic'],
    });
    await update(admin, { status: 'done' });
    state = await update(admin, { status: 'later' });
    expect(state.assistant.status).toBe('done');
  });

  it('a una clínica anterior no se le abre solo ni pierde lo que ya tenía', async () => {
    await call('patch', '/settings/schedule', existingAdmin)
      .send({ days: morning })
      .expect(200);
    const state = await update(existingAdmin, { status: 'later' });
    expect(state.assistant.status).toBeNull();
    expect(hours(state).done).toBe(true);
    // Los pasos de una clínica no se apuntan en otra.
    expect(state.assistant.confirmedSteps).toEqual(['hours']);
  });
});
