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

const PASSWORD = 'Hitos-Puesta-Marcha-1!';

interface Item {
  key: string;
  done: boolean;
  reviewedBy?: string;
}
interface Milestone {
  key: string;
  status: string;
  items: Item[];
}
interface State {
  milestones: Milestone[];
  showOnDashboard: boolean;
}

const week = (open: Record<number, [string, string][]>) =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: (open[weekday] ?? []).map(([startTime, endTime]) => ({
      startTime,
      endTime,
    })),
  }));

describe('Puesta en marcha por hitos', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  // Administrador que pasa consulta (el de la clínica de prueba).
  let admin: string;
  // Administrador que no pasa consulta.
  let manager: string;
  let doctor: string;
  let reception: string;
  let adminB: string;

  const call = (
    method: 'get' | 'patch' | 'post',
    path: string,
    token: string,
  ) => request(server)[method](path).set('Authorization', `Bearer ${token}`);
  const status = async (token = admin) =>
    (await call('get', '/settings/setup-status', token).expect(200))
      .body as State;
  const milestone = (state: State, key: string) =>
    state.milestones.find((m) => m.key === key)!;

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner);
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const run = Date.now();
    const addUser = async (name: string, role: string) => {
      const email = `${name}-${run}@rls-test.local`;
      await owner.query(
        `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, 'Hitos')`,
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
  }, 30000);

  afterAll(async () => {
    await app?.close();
    if (tenantA) await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner?.end();
  });

  it('solo el administrador, pase o no consulta, la ve y marca revisiones', async () => {
    await request(server).get('/settings/setup-status').expect(401);
    await call('get', '/settings/setup-status', doctor).expect(403);
    await call('get', '/settings/setup-status', reception).expect(403);
    await call('patch', '/settings/setup-status/reviews', doctor)
      .send({ antecedentes: true })
      .expect(403);
    await call('patch', '/settings/setup-status/reviews', reception)
      .send({ insurers: true })
      .expect(403);
    await status(admin);
    await status(manager);
  });

  it('calcula cada hito con los datos reales y reaparece si algo deja de estar listo', async () => {
    let state = await status();
    expect(state.milestones.map((m) => m.key)).toEqual([
      'agenda',
      'consultation',
    ]);
    // Clínica recién creada: sin horario ni tipos de cita ni dirección.
    expect(milestone(state, 'agenda').status).toBe('pending');
    expect(milestone(state, 'consultation').status).toBe('pending');
    expect(state.showOnDashboard).toBe(true);

    const split: [string, string][] = [['09:00', '14:00']];
    await call('patch', '/settings/schedule', admin)
      .send({ days: week({ 0: split, 1: split }) })
      .expect(200);
    state = await status();
    expect(milestone(state, 'agenda').status).toBe('in_progress');
    await call('post', '/settings/appointment-types', admin)
      .send({
        name: 'Primera visita',
        durationMinutes: 30,
        practitionerIds: [],
        whatsapp: false,
      })
      .expect(201);
    state = await status();
    expect(milestone(state, 'agenda').status).toBe('done');
    // Los festivos de la comunidad se recomiendan, sin bloquear.
    expect(
      milestone(state, 'agenda').items.find((i) => i.key === 'holidays')?.done,
    ).toBe(false);

    await owner.query(
      `UPDATE iam.tenants SET address = 'Calle Mayor 1', phone = '910 000 000' WHERE id = $1`,
      [tenantA.id],
    );
    state = await status();
    expect(milestone(state, 'consultation').status).toBe('in_progress');
    // La cláusula informativa la escribe la clínica (Consentimientos).
    expect(
      milestone(state, 'consultation').items.find(
        (i) => i.key === 'privacy-notice',
      )?.done,
    ).toBe(false);
    await call('post', '/consent-templates', manager)
      .send({
        kind: 'informativa',
        title: 'Protección de datos',
        body: 'Texto de la clínica.',
      })
      .expect(201);
    // La revisión se marca a mano, y la puede marcar quien administra sin
    // pasar consulta.
    state = (
      await call('patch', '/settings/setup-status/reviews', manager)
        .send({ antecedentes: true, insurers: true })
        .expect(200)
    ).body as State;
    const consultation = milestone(state, 'consultation');
    expect(consultation.status).toBe('done');
    expect(
      consultation.items.find((i) => i.key === 'antecedentes')?.reviewedBy,
    ).toBe('gestora Hitos');
    // Completados los dos primeros, deja de salir en Inicio.
    expect(state.showOnDashboard).toBe(false);

    // Si algo que estaba listo deja de estarlo, requiere atención y vuelve.
    await call('patch', '/settings/schedule', admin)
      .send({ days: week({}) })
      .expect(200);
    state = await status();
    expect(milestone(state, 'agenda').status).toBe('attention');
    expect(state.showOnDashboard).toBe(true);
    state = (
      await call('patch', '/settings/setup-status/reviews', admin)
        .send({ insurers: false })
        .expect(200)
    ).body as State;
    expect(milestone(state, 'consultation').status).toBe('attention');

    // La otra clínica no se ve afectada.
    const other = await status(adminB);
    expect(milestone(other, 'consultation').status).toBe('pending');
    expect(
      milestone(other, 'consultation').items.find(
        (i) => i.key === 'antecedentes',
      )?.done,
    ).toBe(false);
  });

  it('WhatsApp solo aparece si la plataforma lo habilita, y es opcional', async () => {
    await owner.query(
      `INSERT INTO iam.whatsapp_booking_settings (tenant_id, platform_enabled) VALUES ($1, true)`,
      [tenantB.id],
    );
    const state = await status(adminB);
    expect(milestone(state, 'whatsapp')).toMatchObject({
      status: 'pending',
    });
    expect(
      milestone(state, 'whatsapp').items.map((i) => [i.key, i.done]),
    ).toEqual([
      ['whatsapp-connection', false],
      ['whatsapp-rules', false],
      ['whatsapp-open', false],
    ]);
  });
});
