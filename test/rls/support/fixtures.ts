import * as argon2 from 'argon2';
import { Pool } from 'pg';

export interface TestTenant {
  id: string;
  name: string;
  patientId: string;
  patientFirstName: string;
  patientLastName: string;
  patientName: string;
  userEmail: string;
  userPassword: string;
}

const TEST_PASSWORD = 'RlsTest-Passw0rd!';

// Creates two throwaway tenants with clearly-prefixed, unique names so
// assertions can check "zero rows from the other tenant" rather than just
// "some rows look right". Patients are inserted through the same
// set_config()-in-a-transaction path the real interceptor uses, because
// otolaryn_owner is itself subject to FORCE ROW LEVEL SECURITY.
export async function createTestTenants(
  pool: Pool,
  opts: { openAllHours?: boolean } = {},
): Promise<[TestTenant, TestTenant]> {
  const passwordHash = await argon2.hash(TEST_PASSWORD, {
    type: argon2.argon2id,
  });
  const runId = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  const tenants: TestTenant[] = [];
  for (const label of ['RLS-Test-Alpha', 'RLS-Test-Beta']) {
    const tenantName = `${label}-${runId}`;
    const {
      rows: [{ id: tenantId }],
    } = await pool.query<{ id: string }>(
      `INSERT INTO iam.tenants (name) VALUES ($1) RETURNING id`,
      [tenantName],
    );

    const email = `${label.toLowerCase()}-${runId}@rls-test.local`;
    // El administrador de prueba pasa consulta (staff_function 'profesional'),
    // como el dueño médico de una clínica pequeña: así puede tener citas y ser
    // responsable de consultas, que es lo que necesitan casi todos los tests.
    // Los que prueban a un administrador que no pasa consulta crean el suyo.
    await pool.query(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, staff_function, first_name, last_name)
       VALUES ($1, $2, $3, 'admin', 'profesional', $4, $5)`,
      [tenantId, email, passwordHash, label, `Test-${runId}`],
    );

    // Deliberately NOT seeded here: schedule.e2e-spec.ts's "starts fully
    // closed for a tenant created outside PlatformService" test relies on
    // createTestTenants leaving iam.clinic_hours empty (only
    // PlatformService.createTenant()'s defaultScheduleRows, or this same
    // opts.openAllHours, ever populates it for a test tenant). Any spec
    // that actually needs to book appointments through the API opts in
    // below instead.
    if (opts.openAllHours) {
      await pool.query(
        `INSERT INTO iam.clinic_hours (tenant_id, weekday, start_time, end_time)
         SELECT $1, wd, '00:00', '23:59'
         FROM generate_series(0, 6) AS wd`,
        [tenantId],
      );
    }

    const patientFirstName = label;
    const patientLastName = `Patient ${runId}`;
    const patientName = `${patientFirstName} ${patientLastName}`;
    const client = await pool.connect();
    let patientId: string;
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantId,
      ]);
      const {
        rows: [{ id }],
      } = await client.query<{ id: string }>(
        `INSERT INTO public.patients (tenant_id, first_name, last_name, document_id, date_of_birth, phone)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [
          tenantId,
          patientFirstName,
          patientLastName,
          `DOC-${runId}-${label}`,
          '1990-01-01',
          '+34600000000',
        ],
      );
      patientId = id;
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    tenants.push({
      id: tenantId,
      name: tenantName,
      patientId,
      patientFirstName,
      patientLastName,
      patientName,
      userEmail: email,
      userPassword: TEST_PASSWORD,
    });
  }

  return tenants as [TestTenant, TestTenant];
}

export async function destroyTestTenants(
  pool: Pool,
  tenants: TestTenant[],
): Promise<void> {
  for (const tenant of tenants) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await client.query(
        `DELETE FROM public.clinical_entries WHERE tenant_id = $1`,
        [tenant.id],
      );
      await client.query(
        `DELETE FROM public.appointments WHERE tenant_id = $1`,
        [tenant.id],
      );
      // patient_antecedentes.patient_id -> patients.id has no ON DELETE
      // CASCADE (see PatientAntecedentes1733900000000) — has to go before
      // patients or that delete fails with a foreign-key violation for any
      // test that marked antecedentes on this tenant's patient.
      await client.query(
        `DELETE FROM public.patient_antecedentes WHERE tenant_id = $1`,
        [tenant.id],
      );
      await client.query(`DELETE FROM public.patients WHERE tenant_id = $1`, [
        tenant.id,
      ]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const ids = tenants.map((t) => t.id);
  await pool.query(`DELETE FROM iam.users WHERE tenant_id = ANY($1::uuid[])`, [
    ids,
  ]);
  await pool.query(`DELETE FROM iam.tenants WHERE id = ANY($1::uuid[])`, [ids]);
}
