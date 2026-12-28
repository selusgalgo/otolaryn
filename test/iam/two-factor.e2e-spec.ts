import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import request from 'supertest';
import { currentStep, totpCode } from '../../src/iam/two-factor/totp.util';
import { createTestApp } from '../rls/support/app';
import {
  createTestTenants,
  destroyTestTenants,
  TestTenant,
} from '../rls/support/fixtures';
import { ownerPool } from '../rls/support/pools';

interface LoginBody {
  accessToken?: string;
  twoFactorRequired?: boolean;
  challenge?: string;
  trustedDeviceToken?: string;
}

interface TestUser {
  id: string;
  email: string;
  name: string;
}

const PASSWORD = 'TwoFactorTest-1!';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function fromBase32(text: string): Buffer {
  let bits = '';
  for (const char of text)
    bits += ALPHABET.indexOf(char).toString(2).padStart(5, '0');
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => parseInt(byte, 2)));
}

describe('Doble factor', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let adminA: string;
  let adminB: string;
  let superadmin: string;
  let superadminEmail: string;
  let passwordHash: string;
  let counter = 0;

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function newUser(role = 'recepcion'): Promise<TestUser> {
    counter += 1;
    const name = `Doble${counter}`;
    const email = `two-factor-${Date.now()}-${counter}@rls-test.local`;
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
       VALUES ($1, $2, $3, $4, $5, 'Prueba') RETURNING id`,
      [tenantA.id, email, passwordHash, role, name],
    );
    return { id: rows[0].id, email, name };
  }

  async function login(
    email: string,
    extra: object = {},
    password = PASSWORD,
  ): Promise<LoginBody> {
    const res = await request(server)
      .post('/auth/login')
      .send({ identifier: email, password, ...extra })
      .expect(200);
    return res.body as LoginBody;
  }

  // Un código que aún no se ha usado: cada uno vale una sola vez y los tests
  // van más deprisa que los 30 segundos.
  async function freshCode(user: TestUser, secret: Buffer): Promise<string> {
    await owner.query(
      `UPDATE iam.user_two_factor SET last_used_step = 0 WHERE user_id = $1`,
      [user.id],
    );
    return totpCode(secret, currentStep());
  }

  async function activate(user: TestUser) {
    const { accessToken } = await login(user.email);
    const setup = await request(server)
      .post('/account/two-factor/setup')
      .set(bearer(accessToken!))
      .send({ password: PASSWORD })
      .expect(200);
    const secret = fromBase32((setup.body as { secret: string }).secret);
    const enabled = await request(server)
      .post('/account/two-factor/enable')
      .set(bearer(accessToken!))
      .send({ code: totpCode(secret, currentStep()) })
      .expect(200);
    const body = enabled.body as {
      accessToken: string;
      recoveryCodes: string[];
    };
    return {
      secret,
      oldToken: accessToken!,
      token: body.accessToken,
      recoveryCodes: body.recoveryCodes,
    };
  }

  const verify = (challenge: string, code: string, extra: object = {}) =>
    request(server)
      .post('/auth/two-factor')
      .send({ challenge, code, ...extra });

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner);
    passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    superadminEmail = `two-factor-super-${Date.now()}@rls-test.local`;
    await owner.query(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
       VALUES (NULL, $1, $2, 'superadmin', 'Super', 'Prueba')`,
      [superadminEmail, passwordHash],
    );
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    adminA = (await login(tenantA.userEmail, {}, tenantA.userPassword))
      .accessToken!;
    adminB = (await login(tenantB.userEmail, {}, tenantB.userPassword))
      .accessToken!;
    superadmin = (await login(superadminEmail)).accessToken!;
  }, 30000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner.query(`DELETE FROM iam.users WHERE email = $1`, [
      superadminEmail,
    ]);
    await owner.end();
  });

  it('sin activarlo se entra como siempre, también a medio activar', async () => {
    const user = await newUser();
    const { accessToken } = await login(user.email);
    await request(server)
      .post('/account/two-factor/setup')
      .set(bearer(accessToken!))
      .send({ password: PASSWORD })
      .expect(200);
    expect(await login(user.email)).toEqual({
      accessToken: expect.any(String) as string,
    });
  });

  it('activado, la contraseña sola no abre sesión y el código sí', async () => {
    const user = await newUser();
    const { secret, oldToken, token, recoveryCodes } = await activate(user);
    expect(recoveryCodes).toHaveLength(10);
    // Se cierran las demás sesiones, no la que lo activa.
    await request(server).get('/auth/me').set(bearer(oldToken)).expect(401);
    await request(server).get('/auth/me').set(bearer(token)).expect(200);

    const first = await login(user.email);
    expect(first).toEqual({
      twoFactorRequired: true,
      challenge: expect.any(String) as string,
    });
    // El resguardo de la contraseña no sirve como sesión.
    await request(server)
      .get('/auth/me')
      .set(bearer(first.challenge!))
      .expect(401);

    const res = await verify(
      first.challenge!,
      await freshCode(user, secret),
    ).expect(200);
    await request(server)
      .get('/auth/me')
      .set(bearer((res.body as LoginBody).accessToken!))
      .expect(200);
  });

  it('una sesión no sirve como resguardo de la contraseña', async () => {
    const user = await newUser();
    const { secret, token } = await activate(user);
    const res = await verify(token, await freshCode(user, secret)).expect(401);
    expect(res.body).toMatchObject({ code: 'TWO_FACTOR_CHALLENGE_EXPIRED' });
  });

  it('cada código vale una sola vez, también con dos peticiones a la vez', async () => {
    const user = await newUser();
    const { secret } = await activate(user);
    const { challenge } = await login(user.email);
    const code = await freshCode(user, secret);
    const results = await Promise.all([
      verify(challenge!, code),
      verify(challenge!, code),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('a los 5 fallos seguidos bloquea, aunque lleguen a la vez y el siguiente acierte', async () => {
    const user = await newUser();
    const { secret } = await activate(user);
    const { challenge } = await login(user.email);
    const results = await Promise.all(
      Array.from({ length: 8 }, () => verify(challenge!, 'no-es-este')),
    );
    expect(results.filter((r) => r.status === 400)).toHaveLength(5);
    expect(results.filter((r) => r.status === 429)).toHaveLength(3);
    await verify(challenge!, await freshCode(user, secret)).expect(429);
  });

  it('un código de recuperación entra una vez y queda registrado', async () => {
    const user = await newUser();
    const { recoveryCodes, token } = await activate(user);
    const { challenge } = await login(user.email);
    const code = recoveryCodes[0].toLowerCase().replaceAll('-', ' ');
    await verify(challenge!, code).expect(200);
    await verify(challenge!, code).expect(400);
    const status = await request(server)
      .get('/account/two-factor')
      .set(bearer(token))
      .expect(200);
    expect(status.body).toMatchObject({ enabled: true, recoveryCodesLeft: 9 });
    const events = await request(server)
      .get('/users/two-factor-events')
      .set(bearer(adminA))
      .expect(200);
    expect(
      (events.body as { userName: string; event: string }[])
        .filter((e) => e.userName === `${user.name} Prueba`)
        .map((e) => e.event),
    ).toEqual(['recovery_code_used', 'enabled']);
  });

  it('renovar los códigos de recuperación anula los anteriores', async () => {
    const user = await newUser();
    const { secret, token, recoveryCodes } = await activate(user);
    const res = await request(server)
      .post('/account/two-factor/recovery-codes')
      .set(bearer(token))
      .send({ code: await freshCode(user, secret) })
      .expect(200);
    const renewed = (res.body as { recoveryCodes: string[] }).recoveryCodes;
    const { challenge } = await login(user.email);
    await verify(challenge!, recoveryCodes[0]).expect(400);
    await verify(challenge!, renewed[0]).expect(200);
  });

  it('un equipo recordado no pide el código hasta que se cambia la contraseña, caduca o se olvida', async () => {
    const user = await newUser();
    const { secret, token } = await activate(user);
    const { challenge } = await login(user.email);
    const res = await verify(challenge!, await freshCode(user, secret), {
      rememberDevice: true,
    }).expect(200);
    const { trustedDeviceToken } = res.body as LoginBody;
    const remembered = { trustedDeviceToken };
    expect(await login(user.email, remembered)).toHaveProperty('accessToken');

    // No vale para otra persona.
    const other = await newUser();
    await activate(other);
    expect(await login(other.email, remembered)).toHaveProperty(
      'twoFactorRequired',
      true,
    );

    await owner.query(
      `UPDATE iam.trusted_devices SET expires_at = now() - interval '1 minute' WHERE user_id = $1`,
      [user.id],
    );
    expect(await login(user.email, remembered)).toHaveProperty('challenge');
    await owner.query(
      `UPDATE iam.trusted_devices SET expires_at = now() + interval '1 day' WHERE user_id = $1`,
      [user.id],
    );
    expect(await login(user.email, remembered)).toHaveProperty('accessToken');

    await request(server)
      .patch('/account/password')
      .set(bearer(token))
      .send({ currentPassword: PASSWORD, newPassword: `${PASSWORD}2` })
      .expect(200);
    const changed = await login(user.email, remembered, `${PASSWORD}2`);
    expect(changed).toHaveProperty('challenge');

    const again = await verify(
      changed.challenge!,
      await freshCode(user, secret),
      { rememberDevice: true },
    ).expect(200);
    const { accessToken, trustedDeviceToken: second } = again.body as LoginBody;
    await request(server)
      .delete('/account/two-factor/trusted-devices')
      .set(bearer(accessToken!))
      .expect(204);
    expect(
      await login(user.email, { trustedDeviceToken: second }, `${PASSWORD}2`),
    ).toHaveProperty('challenge');
  });

  it('activar o desactivar exige la contraseña, y desactivar también un código', async () => {
    const user = await newUser();
    const { accessToken } = await login(user.email);
    await request(server)
      .post('/account/two-factor/setup')
      .set(bearer(accessToken!))
      .send({ password: 'otra-cosa' })
      .expect(400);

    const { secret, token } = await activate(user);
    await request(server)
      .post('/account/two-factor/setup')
      .set(bearer(token))
      .send({ password: PASSWORD })
      .expect(409);
    const disable = (body: object) =>
      request(server)
        .post('/account/two-factor/disable')
        .set(bearer(token))
        .send(body);
    await disable({ password: 'otra-cosa', code: '000000' }).expect(400);
    await disable({ password: PASSWORD, code: 'no-es-este' }).expect(400);
    await disable({
      password: PASSWORD,
      code: await freshCode(user, secret),
    }).expect(204);
    expect(await login(user.email)).toHaveProperty('accessToken');
  });

  it('un administrador lo restablece a los de su clínica, no a sí mismo ni a otra', async () => {
    const user = await newUser();
    const { token } = await activate(user);
    const reset = (id: string, as: string) =>
      request(server).delete(`/users/${id}/two-factor`).set(bearer(as));

    await reset(user.id, token).expect(403);
    await reset(user.id, adminB).expect(404);
    expect(await login(user.email)).toHaveProperty('challenge');

    const list = await request(server)
      .get('/users')
      .set(bearer(adminA))
      .expect(200);
    const rows = list.body as { id: string; twoFactorEnabled: boolean }[];
    expect(rows.find((r) => r.id === user.id)?.twoFactorEnabled).toBe(true);

    await reset(user.id, adminA).expect(204);
    await request(server).get('/auth/me').set(bearer(token)).expect(401);
    expect(await login(user.email)).toHaveProperty('accessToken');
    await reset(user.id, adminA).expect(409);

    const self = await owner.query<{ id: string }>(
      `SELECT id FROM iam.users WHERE email = $1`,
      [tenantA.userEmail],
    );
    await reset(self.rows[0].id, adminA).expect(400);

    const others = await request(server)
      .get('/users/two-factor-events')
      .set(bearer(adminB))
      .expect(200);
    expect(others.body).toEqual([]);
  });

  it('la plataforma se lo restablece al administrador de una clínica', async () => {
    const user = await newUser('admin');
    const { token } = await activate(user);
    const path = (tenantId: string) =>
      `/platform/tenants/${tenantId}/users/${user.id}/two-factor`;
    await request(server)
      .delete(path(tenantA.id))
      .set(bearer(token))
      .expect(403);
    await request(server)
      .delete(path(tenantB.id))
      .set(bearer(superadmin))
      .expect(404);
    await request(server)
      .delete(path(tenantA.id))
      .set(bearer(superadmin))
      .expect(204);
    expect(await login(user.email)).toHaveProperty('accessToken');
  });

  it('recepción no ve quién tiene el doble factor', async () => {
    const user = await newUser();
    const { accessToken } = await login(user.email);
    const list = await request(server)
      .get('/users?bookable=true')
      .set(bearer(accessToken!))
      .expect(200);
    for (const row of list.body as object[])
      expect(row).not.toHaveProperty('twoFactorEnabled');
    await request(server)
      .get('/users/two-factor-events')
      .set(bearer(accessToken!))
      .expect(403);
  });

  it('el secreto y los códigos no se guardan en claro', async () => {
    const user = await newUser();
    const { secret, recoveryCodes } = await activate(user);
    const { rows } = await owner.query<{
      secret: Buffer;
      recovery_code_hashes: string[];
    }>(
      `SELECT secret, recovery_code_hashes FROM iam.user_two_factor WHERE user_id = $1`,
      [user.id],
    );
    expect(rows[0].secret.includes(secret)).toBe(false);
    expect(rows[0].recovery_code_hashes.join()).not.toContain(
      recoveryCodes[0].replaceAll('-', ''),
    );
  });

  it('se puede eliminar un usuario que lo tenía y el registro conserva su nombre', async () => {
    const user = await newUser();
    await activate(user);
    await request(server)
      .delete(`/users/${user.id}`)
      .set(bearer(adminA))
      .expect(204);
    const events = await request(server)
      .get('/users/two-factor-events')
      .set(bearer(adminA))
      .expect(200);
    expect(events.body).toContainEqual(
      expect.objectContaining({
        userId: null,
        userName: `${user.name} Prueba`,
        event: 'enabled',
      }),
    );
  });
});
