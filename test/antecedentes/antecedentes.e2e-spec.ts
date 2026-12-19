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
import { DEFAULT_ANTECEDENTE_TYPE_NAMES } from '../../src/antecedentes/default-antecedente-types';

interface LoginResponse {
  accessToken: string;
}

interface AntecedenteTypeResponse {
  id: string;
  name: string;
  active: boolean;
  displayOrder: number;
}

interface PatientAntecedenteResponse {
  antecedenteTypeId: string;
  detalle: string | null;
}

const RECEPCION_PASSWORD = 'AntecedentesTest-Recepcion1!';

describe('Antecedentes', () => {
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

    // createTestTenants inserts tenants with raw SQL, bypassing
    // PlatformService.createTenant — so unlike a real tenant created
    // through the app, it doesn't get the default antecedente_types
    // seeded automatically. Seed them here the same way the historical
    // migration and createTenant both do: set_config first, since this
    // table has FORCE ROW LEVEL SECURITY.
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      for (const [index, name] of DEFAULT_ANTECEDENTE_TYPE_NAMES.entries()) {
        await client.query(
          `INSERT INTO public.antecedente_types (tenant_id, name, display_order) VALUES ($1, $2, $3)`,
          [tenantA.id, name, index],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const recepcionHash = await argon2.hash(RECEPCION_PASSWORD, {
      type: argon2.argon2id,
    });
    const recepcionEmail = `antecedentes-recepcion-${Date.now()}@rls-test.local`;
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

  it('lists the seeded default antecedente types', async () => {
    const res = await request(server)
      .get('/antecedente-types')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    const names = (res.body as AntecedenteTypeResponse[]).map((t) => t.name);
    expect(names).toEqual(DEFAULT_ANTECEDENTE_TYPE_NAMES);
    // Drug allergies are a field of the patient record now, not an
    // antecedente (migration 1738600000000-PatientAllergiesMedications).
    expect(names).not.toContain('Alergias medicamentosas');
  });

  it('creates, deactivates and isolates a custom antecedente type', async () => {
    const created = await request(server)
      .post('/antecedente-types')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Antecedente de prueba' });
    expect(created.status).toBe(201);
    const id = (created.body as AntecedenteTypeResponse).id;

    const deactivated = await request(server)
      .patch(`/antecedente-types/${id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ active: false });
    expect(deactivated.status).toBe(200);
    expect((deactivated.body as AntecedenteTypeResponse).active).toBe(false);

    const listB = await request(server)
      .get('/antecedente-types')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(
      (listB.body as AntecedenteTypeResponse[]).some((t) => t.id === id),
    ).toBe(false);
  });

  it('marks and unmarks antecedentes for a patient, with and without detalle', async () => {
    const tabaco = await request(server)
      .get('/antecedente-types')
      .set('Authorization', `Bearer ${tokenA}`);
    const tabacoId = (tabaco.body as AntecedenteTypeResponse[]).find(
      (t) => t.name === 'Tabaco',
    )!.id;
    const alcoholId = (tabaco.body as AntecedenteTypeResponse[]).find(
      (t) => t.name === 'Alcohol',
    )!.id;

    const marked = await request(server)
      .put(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        items: [
          { antecedenteTypeId: tabacoId, detalle: '4-5 cigarrillos/día' },
          { antecedenteTypeId: alcoholId },
        ],
      });
    expect(marked.status).toBe(200);
    const body = marked.body as PatientAntecedenteResponse[];
    expect(body).toHaveLength(2);
    expect(body.find((i) => i.antecedenteTypeId === tabacoId)?.detalle).toBe(
      '4-5 cigarrillos/día',
    );
    expect(
      body.find((i) => i.antecedenteTypeId === alcoholId)?.detalle,
    ).toBeNull();

    // Full replace: dropping Alcohol from the submitted list unmarks it.
    const replaced = await request(server)
      .put(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ antecedenteTypeId: tabacoId }] });
    expect(replaced.status).toBe(200);
    expect(replaced.body as PatientAntecedenteResponse[]).toHaveLength(1);

    const read = await request(server)
      .get(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(read.body as PatientAntecedenteResponse[]).toHaveLength(1);

    // Configuración sabe cuáles están en uso para ofrecer «Desactivar».
    const types = await request(server)
      .get('/antecedente-types')
      .set('Authorization', `Bearer ${tokenA}`);
    const usage = new Map(
      (types.body as (AntecedenteTypeResponse & { inUse: number })[]).map(
        (t) => [t.id, t.inUse],
      ),
    );
    expect(usage.get(tabacoId)).toBe(1);
    expect(usage.get(alcoholId)).toBe(0);
  });

  it('rejects marking an antecedente type that does not exist', async () => {
    const res = await request(server)
      .put(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        items: [{ antecedenteTypeId: '00000000-0000-4000-8000-000000000000' }],
      });
    expect(res.status).toBe(400);
  });

  it('creates a familiar antecedente type, independent from personal ones', async () => {
    const created = await request(server)
      .post('/antecedente-types')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Cáncer familiar de prueba', category: 'familiar' });
    expect(created.status).toBe(201);
    expect(
      (created.body as AntecedenteTypeResponse & { category: string }).category,
    ).toBe('familiar');

    // No category sent at all -> defaults to 'personal', same as every
    // type created before this field existed.
    const defaulted = await request(server)
      .post('/antecedente-types')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Antecedente sin categoría de prueba' });
    expect(defaulted.status).toBe(201);
    expect(
      (defaulted.body as AntecedenteTypeResponse & { category: string })
        .category,
    ).toBe('personal');
  });

  it('scopes PUT .../antecedentes by category: saving familiares never touches personales', async () => {
    const types = (
      await request(server)
        .get('/antecedente-types')
        .set('Authorization', `Bearer ${tokenA}`)
    ).body as (AntecedenteTypeResponse & { category: string })[];
    const tabacoId = types.find((t) => t.name === 'Tabaco')!.id;
    const familiarId = types.find((t) => t.category === 'familiar')!.id;

    // Mark a personal antecedente first.
    await request(server)
      .put(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ category: 'personal', items: [{ antecedenteTypeId: tabacoId }] })
      .expect(200);

    // Now save Antecedentes familiares — must not wipe out Tabaco above.
    const savedFamiliar = await request(server)
      .put(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        category: 'familiar',
        items: [{ antecedenteTypeId: familiarId }],
      });
    expect(savedFamiliar.status).toBe(200);

    const read = await request(server)
      .get(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`);
    const ids = (read.body as PatientAntecedenteResponse[]).map(
      (i) => i.antecedenteTypeId,
    );
    expect(ids).toContain(tabacoId);
    expect(ids).toContain(familiarId);

    // Rejects a mismatched category: a personal type id sent under
    // category: 'familiar'.
    const mismatched = await request(server)
      .put(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ category: 'familiar', items: [{ antecedenteTypeId: tabacoId }] });
    expect(mismatched.status).toBe(400);
  });

  it('forbids recepcion from reading or marking antecedentes', async () => {
    const read = await request(server)
      .get('/antecedente-types')
      .set('Authorization', `Bearer ${tokenRecepcion}`);
    expect(read.status).toBe(403);

    const write = await request(server)
      .put(`/patients/${tenantA.patientId}/antecedentes`)
      .set('Authorization', `Bearer ${tokenRecepcion}`)
      .send({ items: [] });
    expect(write.status).toBe(403);
  });

  // Fase 3 · «Completar primera ficha»: datos, alergias, medicación,
  // resumen clínico y antecedentes con un único guardado. Todo o nada: si
  // los antecedentes no valen, los datos del paciente tampoco cambian.
  describe('PUT /patients/:id/first-record', () => {
    const PASSWORD = 'PrimeraFicha-Test1!';
    let tokenProfesional: string;
    let tokenAdminSinConsulta: string;
    let patientId: string;
    let tabacoId: string;
    let familiarId: string;

    async function addUser(
      role: 'profesional' | 'admin',
      staffFunction: 'profesional' | null,
    ): Promise<string> {
      const email = `primera-ficha-${role}-${staffFunction ?? 'sin'}-${Date.now()}@rls-test.local`;
      const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
      await owner.query(
        `INSERT INTO iam.users (tenant_id, email, password_hash, role, staff_function, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, 'Test', 'PrimeraFicha')`,
        [tenantA.id, email, hash, role, staffFunction],
      );
      const login = await request(server)
        .post('/auth/login')
        .send({ identifier: email, password: PASSWORD });
      return (login.body as LoginResponse).accessToken;
    }

    function firstRecord(token: string, body: object, id = patientId) {
      return request(server)
        .put(`/patients/${id}/first-record`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);
    }

    async function readPatient(): Promise<Record<string, unknown>> {
      const res = await request(server)
        .get(`/patients/${patientId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      return res.body as Record<string, unknown>;
    }

    beforeAll(async () => {
      tokenProfesional = await addUser('profesional', null);
      tokenAdminSinConsulta = await addUser('admin', null);
      expect(tokenProfesional).toBeDefined();
      expect(tokenAdminSinConsulta).toBeDefined();

      const created = await request(server)
        .post('/patients')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          firstName: 'Primera',
          lastName: 'Ficha',
          dateOfBirth: '1985-02-02',
          phone: '+34600000088',
        });
      expect(created.status).toBe(201);
      patientId = (created.body as { id: string }).id;

      const types = (
        await request(server)
          .get('/antecedente-types')
          .set('Authorization', `Bearer ${tokenA}`)
      ).body as (AntecedenteTypeResponse & { category: string })[];
      tabacoId = types.find((t) => t.name === 'Tabaco')!.id;
      familiarId = types.find((t) => t.category === 'familiar')!.id;
    });

    it('un profesional lo guarda todo de una vez', async () => {
      const res = await firstRecord(tokenProfesional, {
        patient: {
          firstName: 'Primera',
          lastName: 'Ficha',
          profession: 'Docente',
          drugAllergies: 'Penicilina',
          currentMedications: 'Omeprazol 20 mg',
          notes: '<p>Hipoacusia desde la infancia</p>',
        },
        antecedentes: [
          { antecedenteTypeId: tabacoId, detalle: '10 cigarrillos/día' },
          { antecedenteTypeId: familiarId },
        ],
      });
      expect(res.status).toBe(200);
      const body = res.body as {
        patient: Record<string, unknown>;
        antecedentes: PatientAntecedenteResponse[];
      };
      expect(body.patient.drugAllergiesStatus).toBe('registradas');
      expect(body.antecedentes).toHaveLength(2);

      const patient = await readPatient();
      expect(patient.profession).toBe('Docente');
      expect(patient.drugAllergies).toBe('Penicilina');
      expect(patient.currentMedications).toBe('Omeprazol 20 mg');
      expect(patient.notes).toContain('Hipoacusia');
    });

    it('«Sin alergias conocidas» queda con fecha, y los antecedentes se sustituyen', async () => {
      const res = await firstRecord(tokenA, {
        patient: { drugAllergies: null, drugAllergiesStatus: 'sin_alergias' },
        antecedentes: [{ antecedenteTypeId: tabacoId }],
      });
      expect(res.status).toBe(200);
      const patient = await readPatient();
      expect(patient.drugAllergiesStatus).toBe('sin_alergias');
      expect(patient.drugAllergiesReviewedAt).toBeTruthy();
      const read = await request(server)
        .get(`/patients/${patientId}/antecedentes`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(
        (read.body as PatientAntecedenteResponse[]).map(
          (a) => a.antecedenteTypeId,
        ),
      ).toEqual([tabacoId]);
    });

    it('un administrador que no pasa consulta también puede', async () => {
      const res = await firstRecord(tokenAdminSinConsulta, {
        patient: { profession: 'Jubilada' },
        antecedentes: [{ antecedenteTypeId: tabacoId }],
      });
      expect(res.status).toBe(200);
      expect((await readPatient()).profession).toBe('Jubilada');
    });

    it('recepción no, y no cambia nada', async () => {
      const res = await firstRecord(tokenRecepcion, {
        patient: { profession: 'Cambiada por recepción' },
        antecedentes: [],
      });
      expect(res.status).toBe(403);
      expect((await readPatient()).profession).toBe('Jubilada');
    });

    it('todo o nada: con un antecedente que no existe, los datos no cambian', async () => {
      const res = await firstRecord(tokenA, {
        patient: { profession: 'No debería guardarse' },
        antecedentes: [
          { antecedenteTypeId: '00000000-0000-4000-8000-000000000000' },
        ],
      });
      expect(res.status).toBe(400);
      expect((await readPatient()).profession).toBe('Jubilada');
    });

    it('rechaza campos que no son del paciente y pacientes de otra clínica', async () => {
      const unknownField = await firstRecord(tokenA, {
        patient: { tenantId: tenantB.id },
        antecedentes: [],
      });
      expect(unknownField.status).toBe(400);

      const otherClinic = await firstRecord(tokenB, {
        patient: { profession: 'Intrusa' },
        antecedentes: [],
      });
      expect(otherClinic.status).toBe(404);
      expect((await readPatient()).profession).toBe('Jubilada');
    });
  });
});
