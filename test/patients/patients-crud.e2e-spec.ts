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

interface PatientResponse {
  id: string;
  tenantId: string;
  firstName: string;
  lastName: string;
  documentId: string | null;
  dateOfBirth: string;
  phone: string;
  email: string | null;
  address: string | null;
  notes: string | null;
  firstConsultationDate: string | null;
  firstConsultationOverride: string | null;
  legacyId: string | null;
}

interface PaginatedPatients {
  data: PatientResponse[];
  total: number;
  page: number;
  pageSize: number;
}

// documentId must stay under CreatePatientDto's 20-char limit (a real
// DNI/NIE/passport never gets close to that) and, unlike lastName, needs to
// be *deterministic* per suffix — some tests call samplePatient() with the
// same suffix twice on purpose, to create an intentional document_id
// collision. A short hash keeps both properties: same suffix -> same id,
// any suffix -> fits the limit.
function shortHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function samplePatient(suffix: string) {
  return {
    firstName: 'Test',
    lastName: `Patient ${suffix}`,
    documentId: `D-${shortHash(suffix)}`,
    dateOfBirth: '1992-05-01',
    phone: '+34611111111',
  };
}

describe('Patients CRUD', () => {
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

  it('creates a patient and returns it with the fields supplied', async () => {
    const payload = samplePatient('create');
    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(payload);

    expect(res.status).toBe(201);
    const body = res.body as PatientResponse;
    expect(body.firstName).toBe('Test');
    expect(body.lastName).toBe('Patient create');
    expect(body.documentId).toBe(payload.documentId);
    expect(body.tenantId).toBe(tenantA.id);
  });

  it('auto-assigns a sequential Número de historia when the request omits legacyId', async () => {
    const first = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('auto-number-1'));
    const second = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('auto-number-2'));

    const firstNumber = Number((first.body as PatientResponse).legacyId);
    const secondNumber = Number((second.body as PatientResponse).legacyId);
    expect(Number.isNaN(firstNumber)).toBe(false);
    expect(secondNumber).toBe(firstNumber + 1);
  });

  it('respects an explicit legacyId instead of assigning one (the import path)', async () => {
    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...samplePatient('explicit-legacy-id'),
        legacyId: 'NH-EXPLICIT-1',
      });

    expect(res.status).toBe(201);
    expect((res.body as PatientResponse).legacyId).toBe('NH-EXPLICIT-1');
  });

  it('continues above the highest imported history even when the counter already exists', async () => {
    // The lower value is deliberately inserted last: use numeric MAX,
    // not text ordering, insertion order, or the first occupied number.
    for (const legacyId of ['18', '1000', '99', 'NH-9999']) {
      await request(server)
        .post('/patients')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ ...samplePatient(`import-number-${legacyId}`), legacyId })
        .expect(201);
    }

    const next = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('after-numeric-import'))
      .expect(201);
    expect((next.body as PatientResponse).legacyId).toBe('1001');
  });

  it('allocates different consecutive histories for simultaneous manual creates', async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(server)
          .post('/patients')
          .set('Authorization', `Bearer ${tokenA}`)
          .send(samplePatient(`concurrent-number-${i}`))
          .expect(201),
      ),
    );
    const numbers = responses
      .map((res) => Number((res.body as PatientResponse).legacyId))
      .sort((a, b) => a - b);
    expect(numbers).toEqual([1002, 1003, 1004, 1005, 1006]);
  });

  it('initializes a missing counter above archived histories without using another tenant’s maximum', async () => {
    const imported = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ ...samplePatient('archived-number'), legacyId: '18' })
      .expect(201);
    await request(server)
      .delete(`/patients/${(imported.body as PatientResponse).id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(204);

    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantB.id,
      ]);
      await client.query(
        'DELETE FROM public.patient_number_counters WHERE tenant_id = $1',
        [tenantB.id],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const next = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenB}`)
      .send(samplePatient('after-archived-number'))
      .expect(201);
    expect((next.body as PatientResponse).legacyId).toBe('19');
  });

  it("keeps each tenant's auto-assigned Número de historia sequence independent", async () => {
    // Two patients in tenant A first, so its counter is well ahead of
    // wherever tenant B's own sequence happens to be — if the two shared
    // one counter, tenant B's next number would jump past its own prior
    // value to keep up with A's instead of simply incrementing by one.
    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('tenant-a-number-1'));
    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('tenant-a-number-2'));

    const bFirst = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenB}`)
      .send(samplePatient('tenant-b-number-1'));
    const bSecond = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenB}`)
      .send(samplePatient('tenant-b-number-2'));

    const bFirstNumber = Number((bFirst.body as PatientResponse).legacyId);
    const bSecondNumber = Number((bSecond.body as PatientResponse).legacyId);
    expect(Number.isNaN(bFirstNumber)).toBe(false);
    expect(bSecondNumber).toBe(bFirstNumber + 1);
  });

  it('rejects a payload missing a required field', async () => {
    const incomplete: Partial<ReturnType<typeof samplePatient>> =
      samplePatient('incomplete');
    delete incomplete.firstName;

    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(incomplete);

    expect(res.status).toBe(400);
  });

  // El alta rápida al dar una cita no pide la fecha de nacimiento.
  it('creates a patient without dateOfBirth and stores it as null', async () => {
    const payload: Partial<ReturnType<typeof samplePatient>> =
      samplePatient('no-birth-date');
    delete payload.dateOfBirth;

    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(payload);

    expect(res.status).toBe(201);
    expect((res.body as PatientResponse).dateOfBirth).toBeNull();
  });

  it('still rejects a dateOfBirth that is not a date', async () => {
    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('bad-birth-date'), dateOfBirth: '31/02/1990' });

    expect(res.status).toBe(400);
  });

  it('rejects a future dateOfBirth on create and on update', async () => {
    const future = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('future-birth'), dateOfBirth: '2999-05-04' })
      .expect(400);
    expect((future.body as { message: string }).message).toBe(
      'La fecha de nacimiento no puede ser posterior a hoy',
    );
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('future-birth-update'))
      .expect(201);
    await request(server)
      .patch(`/patients/${(created.body as PatientResponse).id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dateOfBirth: '2999-05-04' })
      .expect(400);
  });

  it('rejects a payload with an unknown field', async () => {
    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('unknown-field'), notARealField: 'nope' });

    expect(res.status).toBe(400);
  });

  it('fetches a created patient by id', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('fetch-by-id'));

    const id = (created.body as PatientResponse).id;

    const res = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect((res.body as PatientResponse).id).toBe(id);
  });

  it('derives firstConsultationDate from the earliest clinical entry instead of a stored field', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('first-consultation'));
    const id = (created.body as PatientResponse).id;

    const before = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    // No consultas yet — nothing to derive it from.
    expect((before.body as PatientResponse).firstConsultationDate).toBeNull();

    await request(server)
      .post(`/patients/${id}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        visitDate: '2020-06-15T10:00:00.000Z',
        chiefComplaint: 'Revisión',
      });
    // Earlier than the one above — created second, but it's the one that
    // should win as "first consultation".
    await request(server)
      .post(`/patients/${id}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        visitDate: '2018-02-01T10:00:00.000Z',
        chiefComplaint: 'Primera visita',
      });

    const after = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect((after.body as PatientResponse).firstConsultationDate).toBe(
      '2018-02-01',
    );
  });

  // Covers the real gap firstConsultationOverride exists for: a patient
  // whose true first visit was never recorded as a clinical entry at all
  // (common for ones brought in by the legacy import).
  it('uses firstConsultationOverride when there are no clinical entries to derive a date from', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('override-no-entries'));
    const id = (created.body as PatientResponse).id;

    await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ firstConsultationOverride: '2005-03-10' });

    const res = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect((res.body as PatientResponse).firstConsultationOverride).toBe(
      '2005-03-10',
    );
    expect((res.body as PatientResponse).firstConsultationDate).toBe(
      '2005-03-10',
    );
  });

  // The override is a floor for missing history, not a value that shadows
  // a real, earlier consulta once one gets recorded — otherwise someone
  // would have to remember to go clear it by hand.
  it('prefers an earlier real clinical entry over a later firstConsultationOverride', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('override-superseded'));
    const id = (created.body as PatientResponse).id;

    await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ firstConsultationOverride: '2010-01-01' });

    await request(server)
      .post(`/patients/${id}/clinical-entries`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        visitDate: '2003-09-20T10:00:00.000Z',
        chiefComplaint: 'Primera visita real, registrada después',
      });

    const res = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect((res.body as PatientResponse).firstConsultationDate).toBe(
      '2003-09-20',
    );
  });

  it('clears firstConsultationOverride when explicitly set to null', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('override-clear'));
    const id = (created.body as PatientResponse).id;

    await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ firstConsultationOverride: '2012-07-04' });

    await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ firstConsultationOverride: null });

    const res = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect((res.body as PatientResponse).firstConsultationOverride).toBeNull();
    expect((res.body as PatientResponse).firstConsultationDate).toBeNull();
  });

  it('returns 404 for a nonexistent patient id', async () => {
    const res = await request(server)
      .get('/patients/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed patient id', async () => {
    const res = await request(server)
      .get('/patients/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
  });

  it('updates a patient with PATCH', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('update'));

    const id = (created.body as PatientResponse).id;

    const res = await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ phone: '+34699999999' });

    expect(res.status).toBe(200);
    // Guardado en el formato único de teléfono.
    expect((res.body as PatientResponse).phone).toBe('+34 699 999 999');
    expect((res.body as PatientResponse).lastName).toBe('Patient update');
  });

  it('clears an optional field back to null when PATCHed with null, not just left as-is', async () => {
    // The ficha's edit form sends an explicit null for a field the user
    // blanked out — a real bug once had it omit the key instead, which
    // PATCH treats as "leave unchanged", so a DNI once set could never be
    // erased. @IsOptional() on UpdatePatientDto must skip validation on
    // null the same way it does on undefined for this to work.
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('clear-document-id'), documentId: 'D-CLEARME' });
    const id = (created.body as PatientResponse).id;
    expect((created.body as PatientResponse).documentId).toBe('D-CLEARME');

    const res = await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ documentId: null });

    expect(res.status).toBe(200);
    expect((res.body as PatientResponse).documentId).toBeNull();
  });

  // Fase 4 · punto 9: la letra del DNI/NIE se comprueba al dar de alta o al
  // cambiarlo, sin bloquear pasaportes ni las fichas que ya la tienen mal.
  it('rejects a DNI or NIE with the wrong letter, but not passports', async () => {
    const wrongDni = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('dni-wrong'), documentId: '87654321A' })
      .expect(400);
    expect((wrongDni.body as { message: string }).message).toBe(
      'La letra del documento no corresponde a ese DNI. Revisa el número y la letra.',
    );
    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('nie-wrong'), documentId: 'X1234567A' })
      .expect(400);

    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('dni-ok'), documentId: '87654321X' })
      .expect(201);
    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('passport'), documentId: 'PAA123456' })
      .expect(201);
  });

  it('still lets an old record with a wrong DNI letter be edited, unless the document changes', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...samplePatient('legacy-dni'), documentId: '11111111H' })
      .expect(201);
    const id = (created.body as PatientResponse).id;
    // Una ficha del legado con la letra mal.
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      await client.query(
        `UPDATE public.patients SET document_id = '11111111A' WHERE id = $1`,
        [id],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    // La ficha reenvía el documento tal cual (con otro formato, incluso).
    await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ documentId: '11.111.111-a', phone: '+34622222222' })
      .expect(200);

    await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ documentId: '22222222A' })
      .expect(400);
    const fixed = await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ documentId: '22222222J' })
      .expect(200);
    expect((fixed.body as PatientResponse).documentId).toBe('22222222J');
  });

  // Fase 4 · punto 9: un único formato de teléfono, se escriba como se
  // escriba; lo que no es un teléfono claro se guarda como llega.
  it('stores phones in a single format on create and on update', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...samplePatient('phone-format'),
        phone: '600-12-31-23',
        phone2: '0044 7700 900123',
      })
      .expect(201);
    const body = created.body as PatientResponse & { phone2: string | null };
    expect(body.phone).toBe('+34 600 123 123');
    expect(body.phone2).toBe('+447700900123');

    const updated = await request(server)
      .patch(`/patients/${body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ phone: '954.123.456', phone2: '600111222/954111111' })
      .expect(200);
    const after = updated.body as PatientResponse & { phone2: string | null };
    expect(after.phone).toBe('+34 954 123 456');
    expect(after.phone2).toBe('600111222/954111111');
  });

  it('rejects an incomplete phone, but keeps editable a record that already had one', async () => {
    const post = (extra: object) =>
      request(server)
        .post('/patients')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ ...samplePatient('short-phone'), ...extra });
    const rejected = await post({ phone: '6123' }).expect(400);
    expect((rejected.body as { message: string }).message).toContain(
      'El teléfono está incompleto',
    );
    // Uno de otro país, más corto que los de aquí, sí.
    const created = await post({ phone: '+376 312 345' }).expect(201);
    const id = (created.body as PatientResponse).id;
    const patch = (body: object) =>
      request(server)
        .patch(`/patients/${id}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(body);
    await patch({ phone2: '91 555' }).expect(400);
    // Una ficha antigua que ya lo tenía así.
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      await client.query(
        `UPDATE public.patients SET phone = '6123' WHERE id = $1`,
        [id],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    await patch({ phone: '6123', city: 'Sevilla' }).expect(200);
    await patch({ phone: '61234' }).expect(400);
  });

  it('sanitizes rich text in Notas: keeps the allowed formatting tags, strips everything else', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('rich-notes'));
    const id = (created.body as PatientResponse).id;

    const res = await request(server)
      .patch(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        notes:
          '<p><strong>Alérgico</strong> a penicilina</p><script>alert(1)</script><img src=x onerror=alert(1)>',
      });

    expect(res.status).toBe(200);
    expect((res.body as PatientResponse).notes).toBe(
      '<p><strong>Alérgico</strong> a penicilina</p>',
    );
  });

  it('soft-deletes a patient: it disappears from GET by id and from the list, but the document_id becomes reusable', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('soft-delete'));
    const id = (created.body as PatientResponse).id;

    const del = await request(server)
      .delete(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(del.status).toBe(204);

    const getAfterDelete = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(getAfterDelete.status).toBe(404);

    const list = await request(server)
      .get('/patients?pageSize=100')
      .set('Authorization', `Bearer ${tokenA}`);
    const ids = (list.body as PaginatedPatients).data.map((p) => p.id);
    expect(ids).not.toContain(id);

    // Same document_id, reused after the soft-delete — must be allowed.
    const recreated = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('soft-delete'));
    expect(recreated.status).toBe(201);
  });

  it('rejects a duplicate document_id within the same tenant with 409', async () => {
    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('duplicate'));

    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('duplicate'));

    expect(res.status).toBe(409);
  });

  // Regression: a stray leading/trailing space made " 00000002B" and
  // "00000002B" look like different documentIds to the DB's unique index,
  // silently defeating the "no duplicate patient" guarantee — found by the
  // user creating what looked like a duplicate through the real UI.
  it('rejects a duplicate document_id even when padded with whitespace', async () => {
    const base = samplePatient('whitespace-duplicate');
    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(base);

    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...base, documentId: `  ${base.documentId}  ` });

    expect(res.status).toBe(409);
  });

  it('trims whitespace from text fields before saving', async () => {
    const payload = samplePatient('trim-check');
    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...payload,
        firstName: `  ${payload.firstName}  `,
        phone: `  ${payload.phone}  `,
      });

    expect(res.status).toBe(201);
    const body = res.body as PatientResponse;
    expect(body.firstName).toBe(payload.firstName);
    // Sin espacios a los lados y en el formato único de teléfono.
    expect(body.phone).toBe('+34 611 111 111');
  });

  it('allows the same document_id to be reused across different tenants', async () => {
    await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('cross-tenant-shared-doc'));

    const res = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenB}`)
      .send(samplePatient('cross-tenant-shared-doc'));

    expect(res.status).toBe(201);
  });

  it('never lists or returns tenant A patients through tenant B credentials', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(samplePatient('isolation-check'));
    const id = (created.body as PatientResponse).id;

    const getAsB = await request(server)
      .get(`/patients/${id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(getAsB.status).toBe(404);

    const listAsB = await request(server)
      .get('/patients?pageSize=100')
      .set('Authorization', `Bearer ${tokenB}`);
    const idsAsB = (listAsB.body as PaginatedPatients).data.map((p) => p.id);
    expect(idsAsB).not.toContain(id);
  });

  it('paginates results honoring page and pageSize', async () => {
    for (let i = 0; i < 3; i++) {
      await request(server)
        .post('/patients')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(samplePatient(`page-${i}`));
    }

    const page1 = await request(server)
      .get('/patients?page=1&pageSize=1')
      .set('Authorization', `Bearer ${tokenA}`);
    const page2 = await request(server)
      .get('/patients?page=2&pageSize=1')
      .set('Authorization', `Bearer ${tokenA}`);

    expect((page1.body as PaginatedPatients).data).toHaveLength(1);
    expect((page2.body as PaginatedPatients).data).toHaveLength(1);
    expect((page1.body as PaginatedPatients).data[0].id).not.toBe(
      (page2.body as PaginatedPatients).data[0].id,
    );
    expect((page1.body as PaginatedPatients).total).toBeGreaterThanOrEqual(4);
  });

  it('searches by first name, last name, document id, and Nº de historia, case-insensitively', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...samplePatient('search-target'),
        firstName: 'Zaragoza',
        lastName: 'Villalobos',
        legacyId: 'NH-SEARCH-101081',
      });
    const id = (created.body as PatientResponse).id;
    const documentId = (created.body as PatientResponse).documentId;
    expect(documentId).not.toBeNull();

    for (const search of [
      'zarago',
      'VILLALOBOS',
      documentId!.toLowerCase(),
      'NH-SEARCH-101081',
      'nh-search-101081',
    ]) {
      const res = await request(server)
        .get(`/patients?search=${encodeURIComponent(search)}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      const ids = (res.body as PaginatedPatients).data.map((p) => p.id);
      expect(ids).toContain(id);
    }
  });

  // El selector de pacientes de la agenda busca por teléfono para distinguir
  // nombres parecidos: se escribe con espacios, guiones o sin prefijo y se
  // guarda como "+34…", así que tienen que encontrarse igual.
  it('searches by phone, whatever way it is typed (spaces, dashes, no country prefix) and also phone2', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...samplePatient('phone-search-target'),
        firstName: 'Telefonia',
        lastName: 'Prueba',
        phone: '+34 655 123 987',
        phone2: '911 222 333',
      });
    expect(created.status).toBe(201);
    const id = (created.body as PatientResponse).id;

    for (const search of [
      '655123987',
      '655 123 987',
      '655-123-987',
      '+34655123987',
      '123987',
      '911222333',
      '911 222',
    ]) {
      const res = await request(server)
        .get(`/patients?search=${encodeURIComponent(search)}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      expect((res.body as PaginatedPatients).data.map((p) => p.id)).toContain(
        id,
      );
    }

    // Un teléfono que no es el suyo no lo encuentra, ni mezclado con su nombre.
    const none = await request(server)
      .get(`/patients?search=${encodeURIComponent('Telefonia 600000999')}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(
      (none.body as PaginatedPatients).data.map((p) => p.id),
    ).not.toContain(id);

    // Nombre + teléfono juntos sí (cada palabra puede casar en un campo distinto).
    const both = await request(server)
      .get(`/patients?search=${encodeURIComponent('Telefonia 655123')}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect((both.body as PaginatedPatients).data.map((p) => p.id)).toContain(
      id,
    );
  });

  // Real-world failure this covers: searching "Hector Sanchez" found
  // nothing, because the old query matched the whole string against one
  // field at a time — "Hector Sanchez" isn't a substring of either
  // "Zaragoza" or "Villalobos" alone, even though it plainly names this
  // patient once first/last name are considered together.
  it('searches by first name and last name combined, as two separate words', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...samplePatient('combined-search-target'),
        firstName: 'Hector',
        lastName: 'Sanchez Cardona',
      });
    const id = (created.body as PatientResponse).id;

    for (const search of [
      'Hector Sanchez',
      'hector sanchez cardona',
      'Sanchez Hector',
    ]) {
      const res = await request(server)
        .get(`/patients?search=${encodeURIComponent(search)}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      const ids = (res.body as PaginatedPatients).data.map((p) => p.id);
      expect(ids).toContain(id);
    }
  });

  it('encuentra a un paciente con o sin tildes, y por el principio de cada palabra', async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...samplePatient('accent-search-target'),
        firstName: 'Ángel',
        lastName: 'Muñoz Güell',
      });
    const id = (created.body as PatientResponse).id;

    for (const search of [
      'angel munoz',
      'ÁNGEL MUÑOZ',
      'guell ang',
      'mun gue',
      'Múñoz',
    ]) {
      const res = await request(server)
        .get(`/patients?search=${encodeURIComponent(search)}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      const ids = (res.body as PaginatedPatients).data.map((p) => p.id);
      expect(ids).toContain(id);
    }
  });

  it("never matches another tenant's patients when searching", async () => {
    const created = await request(server)
      .post('/patients')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        ...samplePatient('cross-tenant-search'),
        firstName: 'Cupertino',
      });

    const res = await request(server)
      .get('/patients?search=Cupertino')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const ids = (res.body as PaginatedPatients).data.map((p) => p.id);
    expect(ids).not.toContain((created.body as PatientResponse).id);
  });
});
