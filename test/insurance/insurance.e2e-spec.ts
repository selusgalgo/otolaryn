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

interface InsuranceEntityResponse {
  id: string;
  name: string;
  active: boolean;
  inUse: number;
}

const RECEPCION_PASSWORD = 'InsuranceTest-Recepcion1!';

describe('Insurance entities', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let tokenA: string;
  let tokenB: string;
  let tokenRecepcion: string;

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner);

    const recepcionHash = await argon2.hash(RECEPCION_PASSWORD, {
      type: argon2.argon2id,
    });
    const recepcionEmail = `insurance-recepcion-${Date.now()}@rls-test.local`;
    await owner.query(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
       VALUES ($1, $2, $3, 'recepcion', 'Test', 'Recepcion')`,
      [tenantA.id, recepcionEmail, recepcionHash],
    );

    app = await createTestApp();
    server = app.getHttpServer() as Server;

    const loginA = await request(server)
      .post('/auth/login')
      .send({ identifier: tenantA.userEmail, password: tenantA.userPassword });
    const loginB = await request(server)
      .post('/auth/login')
      .send({ identifier: tenantB.userEmail, password: tenantB.userPassword });
    const loginRecepcion = await request(server)
      .post('/auth/login')
      .send({ identifier: recepcionEmail, password: RECEPCION_PASSWORD });

    tokenA = (loginA.body as LoginResponse).accessToken;
    tokenB = (loginB.body as LoginResponse).accessToken;
    tokenRecepcion = (loginRecepcion.body as LoginResponse).accessToken;
    expect(tokenA).toBeDefined();
    expect(tokenB).toBeDefined();
    expect(tokenRecepcion).toBeDefined();
  }, 30000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner.end();
  });

  it('creates, lists and renames an insurance entity', async () => {
    const created = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Sanitas' });
    expect(created.status).toBe(201);
    const id = (created.body as InsuranceEntityResponse).id;

    const list = await request(server)
      .get('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(list.status).toBe(200);
    expect(
      (list.body as InsuranceEntityResponse[]).some((e) => e.id === id),
    ).toBe(true);

    const renamed = await request(server)
      .patch(`/insurance-entities/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Sanitas SA' });
    expect(renamed.status).toBe(200);
    expect((renamed.body as InsuranceEntityResponse).name).toBe('Sanitas SA');
  });

  it('rejects a duplicate name (case-insensitive)', async () => {
    await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Adeslas' });

    const dup = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'ADESLAS' });
    expect(dup.status).toBe(409);
  });

  it('deletes an unused entity but blocks deleting one already assigned to a patient', async () => {
    const unused = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'DKV' });
    const unusedId = (unused.body as InsuranceEntityResponse).id;

    const del = await request(server)
      .delete(`/insurance-entities/${unusedId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(del.status).toBe(204);

    const inUse = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Mapfre' });
    const inUseId = (inUse.body as InsuranceEntityResponse).id;

    await request(server)
      .patch(`/patients/${tenantA.patientId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ insuranceEntityId: inUseId });

    const blocked = await request(server)
      .delete(`/insurance-entities/${inUseId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(blocked.status).toBe(409);
    expect((blocked.body as { message: string }).message).toMatch(
      /desactívala/,
    );
  });

  it('deactivates an entity in use instead: it stays on the patient and counts its uses', async () => {
    const created = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Axa Desactivable' });
    const id = (created.body as InsuranceEntityResponse).id;
    expect((created.body as InsuranceEntityResponse).active).toBe(true);

    await request(server)
      .patch(`/patients/${tenantA.patientId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ insuranceEntityId: id })
      .expect(200);

    const list = await request(server)
      .get('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`);
    const listed = (list.body as InsuranceEntityResponse[]).find(
      (e) => e.id === id,
    );
    expect(listed).toMatchObject({ active: true, inUse: 1 });

    const off = await request(server)
      .patch(`/insurance-entities/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ active: false });
    expect(off.status).toBe(200);
    expect((off.body as InsuranceEntityResponse).active).toBe(false);

    const patient = await request(server)
      .get(`/patients/${tenantA.patientId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(
      (patient.body as { insuranceEntityId: string | null }).insuranceEntityId,
    ).toBe(id);

    const recepcion = await request(server)
      .patch(`/insurance-entities/${id}`)
      .set('Authorization', `Bearer ${tokenRecepcion}`)
      .send({ active: true });
    expect(recepcion.status).toBe(403);
  });

  // Lee/escribe como el tenant (RLS forzado también para el owner), igual
  // que hacen los fixtures.
  async function asTenant<T>(
    tenantId: string,
    sql: string,
    params: unknown[],
  ): Promise<T[]> {
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantId,
      ]);
      const res = await client.query(sql, params);
      await client.query('COMMIT');
      return res.rows as T[];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function createEntity(name: string): Promise<string> {
    const res = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name });
    expect(res.status).toBe(201);
    return (res.body as InsuranceEntityResponse).id;
  }

  it('merges a duplicate into another, moving its patients and consultas', async () => {
    const typoId = await createEntity('Asysa');
    const rightId = await createEntity('Asisa');

    await request(server)
      .patch(`/patients/${tenantA.patientId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ insuranceEntityId: typoId })
      .expect(200);

    const entry = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ chiefComplaint: 'Consulta con la aseguradora mal escrita' });
    expect(entry.status).toBe(201);
    const entryId = (entry.body as { id: string }).id;
    await asTenant(
      tenantA.id,
      `UPDATE public.clinical_entries SET insurance_entity_id = $1 WHERE id = $2`,
      [typoId, entryId],
    );

    const merged = await request(server)
      .post(`/insurance-entities/${typoId}/merge`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetId: rightId });
    expect(merged.status).toBe(200);
    expect(merged.body).toEqual({ patients: 1, clinicalEntries: 1 });

    const list = await request(server)
      .get('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`);
    const ids = (list.body as InsuranceEntityResponse[]).map((e) => e.id);
    expect(ids).not.toContain(typoId);
    expect(ids).toContain(rightId);

    const [patient] = await asTenant<{ insurance_entity_id: string }>(
      tenantA.id,
      `SELECT insurance_entity_id FROM public.patients WHERE id = $1`,
      [tenantA.patientId],
    );
    expect(patient.insurance_entity_id).toBe(rightId);
    const [movedEntry] = await asTenant<{ insurance_entity_id: string }>(
      tenantA.id,
      `SELECT insurance_entity_id FROM public.clinical_entries WHERE id = $1`,
      [entryId],
    );
    expect(movedEntry.insurance_entity_id).toBe(rightId);
  });

  it('refuses to merge into itself, into a missing or foreign entity, or as recepcion', async () => {
    const sourceId = await createEntity('Caser Errata');

    const self = await request(server)
      .post(`/insurance-entities/${sourceId}/merge`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetId: sourceId });
    expect(self.status).toBe(400);

    const foreign = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Caser Tenant B' });
    const foreignId = (foreign.body as InsuranceEntityResponse).id;
    const crossTenant = await request(server)
      .post(`/insurance-entities/${sourceId}/merge`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetId: foreignId });
    expect(crossTenant.status).toBe(404);

    const notAdmin = await request(server)
      .post(`/insurance-entities/${sourceId}/merge`)
      .set('Authorization', `Bearer ${tokenRecepcion}`)
      .send({ targetId: foreignId });
    expect(notAdmin.status).toBe(403);

    const list = await request(server)
      .get('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(
      (list.body as InsuranceEntityResponse[]).some((e) => e.id === sourceId),
    ).toBe(true);
  });

  it("does not see another tenant's insurance entities", async () => {
    const created = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Solo Tenant A' });
    const id = (created.body as InsuranceEntityResponse).id;

    const listB = await request(server)
      .get('/insurance-entities')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(
      (listB.body as InsuranceEntityResponse[]).some((e) => e.id === id),
    ).toBe(false);
  });

  it("refuses to assign another tenant's insurance entity to a patient", async () => {
    const created = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Ajena de A' });
    const id = (created.body as InsuranceEntityResponse).id;

    const attempt = await request(server)
      .patch(`/patients/${tenantB.patientId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ insuranceEntityId: id });
    expect(attempt.status).toBe(404);

    // ...so tenant A can still delete it (no foreign row pins it).
    const del = await request(server)
      .delete(`/insurance-entities/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(del.status).toBe(204);
  });

  it('lets recepcion read but not write the catalog', async () => {
    const read = await request(server)
      .get('/insurance-entities')
      .set('Authorization', `Bearer ${tokenRecepcion}`);
    expect(read.status).toBe(200);

    const write = await request(server)
      .post('/insurance-entities')
      .set('Authorization', `Bearer ${tokenRecepcion}`)
      .send({ name: 'Should not be allowed' });
    expect(write.status).toBe(403);
  });
});
