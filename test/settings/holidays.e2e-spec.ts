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

interface Holiday {
  id: string;
  date: string;
  name: string;
  scope: 'national' | 'regional' | 'local';
}
interface HolidaySettings {
  region: string | null;
  regions: { code: string; name: string }[];
  officialYears: number[];
  holidays: Holiday[];
}

const PASSWORD = 'HolidaysTest-Passw0rd!';

// Fechas de 2027 (BOE-A-2026-21254): siguen siendo futuras hasta final de
// 2027, que es hasta donde llega el calendario oficial cargado.
describe('Festivos', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let admin: string;
  let adminB: string;
  let reception: string;
  let doctor: string;
  let doctorId: string;

  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    token = admin,
  ) => request(server)[method](path).set('Authorization', `Bearer ${token}`);
  const settings = (res: { body: unknown }) => res.body as HolidaySettings;
  const on = (body: HolidaySettings, date: string) =>
    body.holidays.find((h) => h.date === date);

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner, {
      openAllHours: true,
    });
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const run = Date.now();
    const addUser = async (name: string, role: string) => {
      const email = `${name}-${run}@rls-test.local`;
      const { rows } = await owner.query<{ id: string }>(
        `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, 'Festivos') RETURNING id`,
        [tenantA.id, email, hash, role, name],
      );
      return { id: rows[0].id, email };
    };
    const receptionUser = await addUser('recepcion', 'recepcion');
    const doctorUser = await addUser('doctora', 'profesional');
    doctorId = doctorUser.id;

    app = await createTestApp();
    server = app.getHttpServer() as Server;
    const login = async (identifier: string, password: string) =>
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
    reception = await login(receptionUser.email, PASSWORD);
    doctor = await login(doctorUser.email, PASSWORD);
  }, 30000);

  afterAll(async () => {
    await app?.close();
    if (tenantA) await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner?.end();
  });

  it('carga los nacionales y los de la comunidad elegida', async () => {
    const start = settings(await call('get', '/settings/holidays').expect(200));
    expect(start.region).toBeNull();
    expect(start.regions).toHaveLength(19);
    expect(start.officialYears).toEqual(expect.arrayContaining([2026, 2027]));

    const national = settings(
      await call('put', '/settings/holidays/region')
        .send({ region: null })
        .expect(200),
    );
    expect(on(national, '2027-12-25')).toMatchObject({
      name: 'Natividad del Señor',
      scope: 'national',
    });
    // San José solo es festivo en algunas comunidades.
    expect(on(national, '2027-03-19')).toBeUndefined();

    const madrid = settings(
      await call('put', '/settings/holidays/region')
        .send({ region: 'MD' })
        .expect(200),
    );
    expect(madrid.region).toBe('MD');
    expect(on(madrid, '2027-03-19')).toMatchObject({
      name: 'San José',
      scope: 'regional',
    });
    expect(on(madrid, '2027-12-25')?.scope).toBe('national');
  });

  it('el día de un festivo no se puede dar cita', async () => {
    await call('put', '/settings/holidays/region')
      .send({ region: 'MD' })
      .expect(200);
    const res = await call(
      'post',
      `/patients/${tenantA.patientId}/appointments`,
    ).send({
      scheduledAt: '2027-12-25T09:00:00.000Z',
      durationMinutes: 30,
      practitionerId: doctorId,
    });
    expect(res.status).toBe(400);
    // Con el motivo: «cerrada a esa hora» hacía probar otras horas.
    expect((res.body as { message: string }).message).toMatch(
      /^Ese día es festivo \(.+\) y la clínica está cerrada$/,
    );
  });

  it('los locales se añaden a mano, se editan y sobreviven a cambiar de comunidad', async () => {
    await call('put', '/settings/holidays/region')
      .send({ region: 'MD' })
      .expect(200);
    const added = settings(
      await call('post', '/settings/holidays')
        .send({ date: '2027-05-15', name: ' San Isidro ' })
        .expect(201),
    );
    const local = on(added, '2027-05-15');
    expect(local).toMatchObject({ name: 'San Isidro', scope: 'local' });

    // Un día que ya es festivo, o ya pasado, no.
    await call('post', '/settings/holidays')
      .send({ date: '2027-12-25', name: 'Otra' })
      .expect(409);
    await call('post', '/settings/holidays')
      .send({ date: '2020-05-15', name: 'Pasado' })
      .expect(400);
    await call('post', '/settings/holidays')
      .send({ date: '2027-02-30', name: 'No existe' })
      .expect(400);

    const edited = settings(
      await call('patch', `/settings/holidays/${local!.id}`)
        .send({ date: '2027-05-14', name: 'Fiesta patronal' })
        .expect(200),
    );
    expect(on(edited, '2027-05-14')).toMatchObject({
      name: 'Fiesta patronal',
      scope: 'local',
    });
    expect(on(edited, '2027-05-15')).toBeUndefined();

    // Cataluña: fuera San José (Madrid), dentro San Juan; el local se queda.
    const catalonia = settings(
      await call('put', '/settings/holidays/region')
        .send({ region: 'CT' })
        .expect(200),
    );
    expect(on(catalonia, '2027-03-19')).toBeUndefined();
    expect(on(catalonia, '2027-06-24')?.scope).toBe('regional');
    expect(on(catalonia, '2027-05-14')?.scope).toBe('local');

    // Un nacional también se puede quitar (la clínica abre ese día).
    const removed = settings(
      await call(
        'delete',
        `/settings/holidays/${on(catalonia, '2027-10-12')!.id}`,
      ).expect(200),
    );
    expect(on(removed, '2027-10-12')).toBeUndefined();
  });

  it('rechaza una comunidad que no existe', async () => {
    await call('put', '/settings/holidays/region')
      .send({ region: 'XX' })
      .expect(400);
  });

  it('solo administración los gestiona, y cada clínica los suyos', async () => {
    await call('get', '/settings/holidays', reception).expect(403);
    await call('get', '/settings/holidays', doctor).expect(403);
    await call('post', '/settings/holidays', reception)
      .send({ date: '2027-05-20', name: 'Intento' })
      .expect(403);

    const own = settings(await call('get', '/settings/holidays').expect(200));
    const id = own.holidays[0].id;
    await call('delete', `/settings/holidays/${id}`, adminB).expect(404);
    await call('patch', `/settings/holidays/${id}`, adminB)
      .send({ name: 'Ajeno' })
      .expect(404);
    expect(
      settings(await call('get', '/settings/holidays', adminB).expect(200))
        .holidays,
    ).toEqual([]);
  });
});
