import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Pool } from 'pg';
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

interface ClinicalEntryResponse {
  id: string;
  tenantId: string;
  patientId: string;
  authorUserId: string;
  chiefComplaint: string;
  examinationFindings: string | null;
  treatment: string | null;
  diagnosis: string | null;
}

interface PaginatedEntries {
  data: ClinicalEntryResponse[];
  total: number;
  page: number;
  pageSize: number;
}

function sampleEntry(complaint = 'Dolor de garganta') {
  return {
    chiefComplaint: complaint,
    examinationFindings: 'Faringe eritematosa',
    diagnosis: 'Faringitis aguda',
    treatment: 'Ibuprofeno 400mg/8h',
  };
}

describe('Historia clinica (clinical entries)', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner);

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
  }, 30000);

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner.end();
  });

  it('creates a clinical entry for an own patient, with authorUserId taken from the JWT', async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(sampleEntry());

    expect(res.status).toBe(201);
    const body = res.body as ClinicalEntryResponse;
    expect(body.patientId).toBe(tenantA.patientId);
    expect(body.authorUserId).toBeTruthy();
  });

  it('sanitizes rich text: keeps the allowed formatting tags, strips everything else', async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...sampleEntry(
          '<p><strong>Dolor</strong> intenso <em>desde ayer</em></p><script>alert(1)</script>',
        ),
        examinationFindings:
          '<p onclick="alert(1)">Faringe <a href="javascript:alert(1)">eritematosa</a></p>',
        treatment: '<h2>Pauta</h2><ul><li>Ibuprofeno</li></ul>',
      });

    expect(res.status).toBe(201);
    const body = res.body as ClinicalEntryResponse;
    expect(body.chiefComplaint).toBe(
      '<p><strong>Dolor</strong> intenso <em>desde ayer</em></p>',
    );
    expect(body.examinationFindings).toBe('<p>Faringe eritematosa</p>');
    expect(body.treatment).toBe('<h2>Pauta</h2><ul><li>Ibuprofeno</li></ul>');
  });

  it('rejects a payload that tries to set authorUserId directly, instead of silently ignoring it', async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...sampleEntry(), authorUserId: 'attacker-supplied-id' });

    expect(res.status).toBe(400);
  });

  it('rejects a payload missing chiefComplaint', async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ diagnosis: 'sin motivo de consulta' });

    expect(res.status).toBe(400);
  });

  it('returns 404 creating an entry for a nonexistent patient id', async () => {
    const res = await request(server)
      .post('/patients/00000000-0000-0000-0000-000000000000/clinical-entries')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(sampleEntry());

    expect(res.status).toBe(404);
  });

  it("returns 404 creating an entry for another tenant's patient (RLS hides it, not a permissions message)", async () => {
    const res = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send(sampleEntry());

    expect(res.status).toBe(404);
  });

  it('lists entries for a patient, paginated', async () => {
    await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(sampleEntry('Revision de seguimiento'));

    const res = await request(server)
      .get(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const body = res.body as PaginatedEntries;
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.every((e) => e.patientId === tenantA.patientId)).toBe(
      true,
    );
  });

  it("never lists tenant A's clinical entries through tenant B credentials", async () => {
    const res = await request(server)
      .get(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenB}`);

    // Tenant B can't even resolve tenant A's patientId (RLS hides it),
    // so this 404s rather than returning an empty/filtered list.
    expect(res.status).toBe(404);
  });

  it('fetches a single entry by id and hides it from a different tenant', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(sampleEntry());
    const id = (created.body as ClinicalEntryResponse).id;

    const asOwner = await request(server)
      .get(`/clinical-entries/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(asOwner.status).toBe(200);

    const asOther = await request(server)
      .get(`/clinical-entries/${id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(asOther.status).toBe(404);
  });

  // tokenA es el admin del propio tenantA — el límite de roles (admin y
  // profesional, nunca recepcion) se cubre en roles.e2e-spec.ts; esto solo
  // confirma que PATCH edita de verdad y solo lo que se envía.
  it('edits a clinical entry in place, leaving fields not sent untouched', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(sampleEntry());
    const id = (created.body as ClinicalEntryResponse).id;

    const patchRes = await request(server)
      .patch(`/clinical-entries/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ diagnosis: 'Diagnóstico corregido' });
    expect(patchRes.status).toBe(200);
    const body = patchRes.body as ClinicalEntryResponse;
    expect(body.diagnosis).toBe('Diagnóstico corregido');
    // No se envió chiefComplaint ni treatment — deben seguir como se
    // crearon, no haberse borrado.
    expect(body.chiefComplaint).toBe(sampleEntry().chiefComplaint);
    expect(body.treatment).toBe(sampleEntry().treatment);
  });

  it('records a revision only when something changed, and hides it from another tenant', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(sampleEntry());
    const id = (created.body as ClinicalEntryResponse).id;

    // Guardar sin cambios no deja rastro.
    await request(server)
      .patch(`/clinical-entries/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ diagnosis: sampleEntry().diagnosis })
      .expect(200);
    const empty = await request(server)
      .get(`/clinical-entries/${id}/revisions`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual([]);

    await request(server)
      .patch(`/clinical-entries/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ treatment: 'Paracetamol 1g/8h' })
      .expect(200);
    const history = await request(server)
      .get(`/clinical-entries/${id}/revisions`)
      .set('Authorization', `Bearer ${tokenA}`);
    const revisions = history.body as Array<{
      changes: Record<string, { before: unknown; after: unknown }>;
    }>;
    expect(revisions).toHaveLength(1);
    expect(Object.keys(revisions[0].changes)).toEqual(['treatment']);
    expect(revisions[0].changes.treatment).toEqual({
      before: sampleEntry().treatment,
      after: 'Paracetamol 1g/8h',
    });

    const otherTenant = await request(server)
      .get(`/clinical-entries/${id}/revisions`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherTenant.status).toBe(404);
  });

  // DELETE itself is admin-only (role boundary covered in
  // roles.e2e-spec.ts) — tokenA here is tenantA's own admin, so this just
  // confirms the soft delete's actual effect: the entry disappears from
  // every normal read, same as a patient's own soft delete.
  it('soft-deletes a clinical entry: it disappears from GET by id and from the list', async () => {
    const created = await request(server)
      .post(`/patients/${tenantA.patientId}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send(sampleEntry('Se elimina'));
    const id = (created.body as ClinicalEntryResponse).id;

    const deleteRes = await request(server)
      .delete(`/clinical-entries/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(deleteRes.status).toBe(204);

    const getAfterDelete = await request(server)
      .get(`/clinical-entries/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(getAfterDelete.status).toBe(404);

    const list = await request(server)
      .get(`/patients/${tenantA.patientId}/clinical-entries?pageSize=100`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect((list.body as PaginatedEntries).data.map((e) => e.id)).not.toContain(
      id,
    );
  });
});
