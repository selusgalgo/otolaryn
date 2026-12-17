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

// Fase 1 · alergias ocultas al pasar consulta: el servidor distingue
// alergias registradas, «Sin alergias conocidas» (con fecha y quién) y «Sin
// preguntar», y no deja que un estado tape unas alergias escritas. Los cuatro
// tipos de usuario pueden registrarlas (Recepción las pregunta al dar de alta).

interface PatientResponse {
  id: string;
  drugAllergies: string | null;
  drugAllergiesStatus: 'sin_preguntar' | 'sin_alergias' | 'registradas';
  drugAllergiesReviewedAt: string | null;
  drugAllergiesReviewedBy: string | null;
}

const PASSWORD = 'Allergies-Passw0rd1!';

describe('Pacientes — estado de las alergias medicamentosas', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenant: TestTenant;

  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  async function insertUser(
    role: 'admin' | 'profesional' | 'recepcion',
    tag: string,
    staffFunction: 'profesional' | null = null,
  ) {
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const email = `allergies-${tag}-${Date.now()}@rls-test.local`;
    const {
      rows: [{ id }],
    } = await owner.query<{ id: string }>(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, staff_function, first_name, last_name)
       VALUES ($1, $2, $3, $4, $5, 'Alergias', $6) RETURNING id`,
      [tenant.id, email, hash, role, staffFunction, tag],
    );
    const res = await request(server)
      .post('/auth/login')
      .send({ identifier: email, password: PASSWORD });
    tokens[tag] = (res.body as { accessToken: string }).accessToken;
    ids[tag] = id;
  }

  const patch = (tag: string, body: Record<string, unknown>) =>
    request(server)
      .patch(`/patients/${tenant.patientId}`)
      .set({ Authorization: `Bearer ${tokens[tag]}` })
      .send(body);

  async function reset() {
    const res = await patch('profesional', {
      drugAllergies: null,
      drugAllergiesStatus: 'sin_preguntar',
    });
    expect(res.status).toBe(200);
  }

  beforeAll(async () => {
    owner = ownerPool();
    [tenant] = await createTestTenants(owner);
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    await insertUser('profesional', 'profesional');
    await insertUser('admin', 'admin-consulta', 'profesional');
    await insertUser('admin', 'admin-sin');
    await insertUser('recepcion', 'recepcion');
  });

  afterAll(async () => {
    await app.close();
    await destroyTestTenants(owner, [tenant]);
    await owner.end();
  });

  beforeEach(reset);

  it('un paciente sin nada registrado está «Sin preguntar»', async () => {
    const res = await request(server)
      .get(`/patients/${tenant.patientId}`)
      .set({ Authorization: `Bearer ${tokens.profesional}` });
    const body = res.body as PatientResponse;
    expect(body.drugAllergiesStatus).toBe('sin_preguntar');
    expect(body.drugAllergiesReviewedAt).toBeNull();
  });

  it.each(['profesional', 'admin-consulta', 'admin-sin', 'recepcion'])(
    '%s puede marcar «Sin alergias conocidas»: queda la fecha y quién',
    async (tag) => {
      const res = await patch(tag, { drugAllergiesStatus: 'sin_alergias' });
      expect(res.status).toBe(200);
      const body = res.body as PatientResponse;
      expect(body.drugAllergiesStatus).toBe('sin_alergias');
      expect(body.drugAllergiesReviewedBy).toBe(ids[tag]);
      expect(body.drugAllergiesReviewedAt).not.toBeNull();
    },
  );

  it('escribir alergias las deja registradas, con quién las escribió', async () => {
    const res = await patch('recepcion', { drugAllergies: ' Penicilina ' });
    expect(res.status).toBe(200);
    const body = res.body as PatientResponse;
    expect(body.drugAllergies).toBe('Penicilina');
    expect(body.drugAllergiesStatus).toBe('registradas');
    expect(body.drugAllergiesReviewedBy).toBe(ids.recepcion);
  });

  it('no deja marcar «Sin alergias conocidas» con alergias escritas', async () => {
    await patch('profesional', { drugAllergies: 'Penicilina' });
    const res = await patch('admin-sin', {
      drugAllergiesStatus: 'sin_alergias',
    });
    expect(res.status).toBe(400);
    const after = await request(server)
      .get(`/patients/${tenant.patientId}`)
      .set({ Authorization: `Bearer ${tokens.profesional}` });
    expect((after.body as PatientResponse).drugAllergies).toBe('Penicilina');
  });

  it('guardar la ficha con el campo vacío no quita «Sin alergias conocidas»', async () => {
    await patch('profesional', { drugAllergiesStatus: 'sin_alergias' });
    const res = await patch('recepcion', {
      drugAllergies: null,
      phone: '+34611111112',
    });
    expect(res.status).toBe(200);
    const body = res.body as PatientResponse;
    expect(body.drugAllergiesStatus).toBe('sin_alergias');
    expect(body.drugAllergiesReviewedBy).toBe(ids.profesional);
  });

  it('borrar unas alergias registradas vuelve a «Sin preguntar»', async () => {
    await patch('profesional', { drugAllergies: 'AAS' });
    const res = await patch('profesional', { drugAllergies: '' });
    expect(res.status).toBe(200);
    expect((res.body as PatientResponse).drugAllergiesStatus).toBe(
      'sin_preguntar',
    );
  });

  it('rechaza un estado que no existe', async () => {
    const res = await patch('profesional', { drugAllergiesStatus: 'quizas' });
    expect(res.status).toBe(400);
  });

  it('un alta con alergias las registra a nombre de quien la da', async () => {
    const res = await request(server)
      .post('/patients')
      .set({ Authorization: `Bearer ${tokens.recepcion}` })
      .send({
        firstName: 'Alta',
        lastName: `Alergias ${Date.now()}`,
        dateOfBirth: '1990-01-01',
        phone: '+34611111113',
        drugAllergies: 'Látex',
      });
    expect(res.status).toBe(201);
    const body = res.body as PatientResponse;
    expect(body.drugAllergiesStatus).toBe('registradas');
    expect(body.drugAllergiesReviewedBy).toBe(ids.recepcion);
  });

  it('la base de datos rechaza un estado que contradiga el texto', async () => {
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await expect(
        client.query(
          `UPDATE public.patients
              SET drug_allergies = 'Penicilina',
                  drug_allergies_status = 'sin_alergias'
            WHERE id = $1`,
          [tenant.patientId],
        ),
      ).rejects.toThrow(/patients_drug_allergies_status_check/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
