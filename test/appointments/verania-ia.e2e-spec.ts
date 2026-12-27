import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import request from 'supertest';
import { createTestApp } from '../rls/support/app';
import {
  createTestTenants,
  destroyTestTenants,
  type TestTenant,
} from '../rls/support/fixtures';
import { ownerPool } from '../rls/support/pools';
import { WhatsappCredentialCrypto } from '../../src/whatsapp-booking/whatsapp-credential-crypto';

const credentialKey = 'cd'.repeat(32);

const routerToken = `test_${'v'.repeat(48)}`;
const CLINIC_NUMBER = '888001';
const OTHER_CLINIC_NUMBER = '888002';
const SENDER = '+34611000001';
const OTHER_SENDER = '+34611000002';

/** Next Monday at least two days ahead, as YYYY-MM-DD in Madrid. */
function nextMonday(): string {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 2);
  while (day.getUTCDay() !== 1) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

async function asTenant(
  owner: Pool,
  tenantId: string,
  work: (client: PoolClient) => Promise<void>,
) {
  const client = await owner.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
      tenantId,
    ]);
    await work(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

describe('Verania IA (asistente de WhatsApp con IA)', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenants: [TestTenant, TestTenant];
  const practitionerId = randomUUID();
  const visitTypeId = randomUUID();
  let insuranceId: string;
  const monday = nextMonday();

  const post = (path: string, body: object, token = routerToken) =>
    request(server)
      .post(`/integrations/verania-ia/${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ phoneNumberId: CLINIC_NUMBER, ...body });

  beforeAll(async () => {
    owner = ownerPool();
    tenants = await createTestTenants(owner);
    const [clinic, other] = tenants;
    await owner.query(
      `INSERT INTO iam.users (id, tenant_id, email, password_hash, role, first_name, last_name, honorific)
       VALUES ($1, $2, $3, 'x', 'profesional', 'Carmen', 'Prieto', 'Dra.')`,
      [practitionerId, clinic.id, `prieto-${practitionerId}@verania.test`],
    );
    await asTenant(owner, clinic.id, async (client) => {
      await client.query(
        `INSERT INTO iam.clinic_hours (tenant_id, weekday, start_time, end_time)
         SELECT $1, wd, r.s::time, r.e::time FROM generate_series(0, 4) wd
         CROSS JOIN (VALUES ('09:00', '14:00'), ('16:00', '20:00')) r(s, e)`,
        [clinic.id],
      );
      await client.query(
        `INSERT INTO iam.whatsapp_booking_settings
           (tenant_id, platform_enabled, clinic_enabled, practitioner_ids, cancellation_enabled, features)
         VALUES ($1, true, true, ARRAY[$2]::uuid[], true, $3)`,
        [
          clinic.id,
          practitionerId,
          JSON.stringify({ receptionPhone: '954000000' }),
        ],
      );
      await client.query(
        `INSERT INTO iam.appointment_types
           (id, tenant_id, name, duration_minutes, practitioner_ids, whatsapp)
         VALUES ($1, $2, 'Revisión', 30, ARRAY[$3]::uuid[], true)`,
        [visitTypeId, clinic.id, practitionerId],
      );
      const {
        rows: [row],
      } = await client.query<{ id: string }>(
        `INSERT INTO public.insurance_entities (tenant_id, name) VALUES ($1, 'Adeslas') RETURNING id`,
        [clinic.id],
      );
      insuranceId = row.id;
      await client.query(
        `INSERT INTO public.whatsapp_tenant_connections (tenant_id, waba_id, phone_number_id, encrypted_access_token, status)
         VALUES ($1, '555001', $2, $3, 'ready')`,
        [
          clinic.id,
          CLINIC_NUMBER,
          new WhatsappCredentialCrypto(credentialKey).encrypt(
            clinic.id,
            'clinic-token',
          ),
        ],
      );
    });
    await asTenant(owner, other.id, (client) =>
      client
        .query(
          `INSERT INTO public.whatsapp_tenant_connections (tenant_id, waba_id, phone_number_id, encrypted_access_token, status)
           VALUES ($1, '555002', $2, 'unused', 'ready')`,
          [other.id, OTHER_CLINIC_NUMBER],
        )
        .then(() => undefined),
    );
    Object.assign(process.env, {
      WHATSAPP_ROUTER_DEMO_TENANT_ID: clinic.id,
      WHATSAPP_CREDENTIAL_KEY: credentialKey,
      WHATSAPP_ROUTER_TOKEN_SHA256: createHash('sha256')
        .update(routerToken)
        .digest('hex'),
    });
    app = await createTestApp();
    server = app.getHttpServer() as Server;
  }, 30000);

  afterAll(async () => {
    await app?.close();
    if (tenants) {
      for (const tenant of tenants)
        await asTenant(owner, tenant.id, async (client) => {
          for (const sql of [
            'DELETE FROM public.whatsapp_booking_activity WHERE tenant_id = $1',
            'DELETE FROM public.whatsapp_tenant_connections WHERE tenant_id = $1',
            'DELETE FROM iam.whatsapp_booking_settings WHERE tenant_id = $1',
            'DELETE FROM iam.clinic_hours WHERE tenant_id = $1',
            'DELETE FROM public.appointments WHERE tenant_id = $1',
            'UPDATE public.patients SET insurance_entity_id = NULL WHERE tenant_id = $1',
            'DELETE FROM public.insurance_entities WHERE tenant_id = $1',
          ])
            await client.query(sql, [tenant.id]);
        });
      await destroyTestTenants(owner, tenants);
    }
    await owner?.end();
    delete process.env.WHATSAPP_ROUTER_DEMO_TENANT_ID;
    delete process.env.WHATSAPP_ROUTER_TOKEN_SHA256;
    delete process.env.WHATSAPP_CREDENTIAL_KEY;
    jest.restoreAllMocks();
  });

  it('exige la credencial de la pasarela y solo atiende a la clínica de la demo', async () => {
    await request(server)
      .post('/integrations/verania-ia/aseguradoras')
      .send({ phoneNumberId: CLINIC_NUMBER })
      .expect(401);
    await post('aseguradoras', {}, `test_${'x'.repeat(48)}`).expect(401);
    await post('aseguradoras', { phoneNumberId: OTHER_CLINIC_NUMBER }).expect(
      403,
    );
    await post('aseguradoras', { phoneNumberId: '999999' }).expect(403);
  });

  it('lista profesionales con sus días y turnos, y las aseguradoras', async () => {
    const people = await post('profesionales', { tipo: 'revision' }).expect(
      200,
    );
    expect(people.body).toEqual({
      ok: true,
      profesionales: [
        {
          id: practitionerId,
          nombre: 'Dra. Carmen Prieto',
          dias: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes'],
          turnos: ['manana', 'tarde'],
        },
      ],
    });
    const insurers = await post('aseguradoras', {}).expect(200);
    expect(insurers.body).toEqual({
      ok: true,
      aseguradoras: [{ id: insuranceId, nombre: 'Adeslas' }],
    });
  });

  it('no ofrece las aseguradoras desactivadas ni las acepta al reservar', async () => {
    const retired = randomUUID();
    await asTenant(owner, tenants[0].id, async (client) => {
      await client.query(
        `INSERT INTO public.insurance_entities (id, tenant_id, name, active)
         VALUES ($1, $2, 'Retirada', false)`,
        [retired, tenants[0].id],
      );
    });
    const insurers = await post('aseguradoras', {}).expect(200);
    expect(insurers.body).toEqual({
      ok: true,
      aseguradoras: [{ id: insuranceId, nombre: 'Adeslas' }],
    });
    const slots = await post('huecos', {
      profesionalId: practitionerId,
      desde: monday,
      dias: 1,
      tipo: 'revision',
    }).expect(200);
    const booked = await post('citas', {
      telefonoWhatsapp: '+34611000004',
      telefono: '+34611000004',
      profesionalId: practitionerId,
      inicio: (slots.body as { huecos: { inicio: string }[] }).huecos[0].inicio,
      tipo: 'revision',
      nombre: 'Rosa Vega Sanz',
      aseguradoraId: retired,
      aseguradoraTexto: 'Retirada',
      motivo: 'Revisión anual',
      ultimoMensajePaciente: 'Sí',
    }).expect(200);
    const { id } = (booked.body as { cita: { id: string } }).cita;
    await asTenant(owner, tenants[0].id, async (client) => {
      const {
        rows: [row],
      } = await client.query<{ insurance: string | null }>(
        `SELECT p.insurance_entity_id AS insurance
         FROM public.appointments a JOIN public.patients p ON p.id = a.patient_id
         WHERE a.id = $1`,
        [id],
      );
      expect(row.insurance).toBeNull();
      await client.query(
        `UPDATE public.appointments SET status = 'cancelled' WHERE id = $1`,
        [id],
      );
    });
  });

  it('explica el horario de siempre de cada uno, no el de un turno por fechas', async () => {
    const period = randomUUID();
    await asTenant(owner, tenants[0].id, async (client) => {
      await client.query(
        `INSERT INTO iam.practitioner_schedule_periods (id, tenant_id, user_id, starts_on, ends_on)
         VALUES ($1, $2, $3, '2099-01-01', '2099-01-31')`,
        [period, tenants[0].id, practitionerId],
      );
      await client.query(
        `INSERT INTO iam.practitioner_hours (tenant_id, user_id, weekday, start_time, end_time, period_id)
         VALUES ($1, $2, 5, '10:00', '12:00', $3)`,
        [tenants[0].id, practitionerId, period],
      );
    });
    try {
      const people = await post('profesionales', { tipo: 'revision' }).expect(
        200,
      );
      expect(
        (people.body as { profesionales: object[] }).profesionales[0],
      ).toMatchObject({
        dias: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes'],
        turnos: ['manana', 'tarde'],
      });
    } finally {
      await asTenant(owner, tenants[0].id, async (client) => {
        await client.query(
          'DELETE FROM iam.practitioner_schedule_periods WHERE id = $1',
          [period],
        );
      });
    }
  });

  it('ofrece solo huecos reales del turno pedido', async () => {
    const res = await post('huecos', {
      profesionalId: practitionerId,
      turno: 'tarde',
      desde: monday,
      dias: 1,
      tipo: 'revision',
    }).expect(200);
    const body = res.body as {
      ok: boolean;
      huecos: { hora: string; inicio: string; dia: string }[];
    };
    expect(body.ok).toBe(true);
    expect(body.huecos).toHaveLength(4);
    for (const slot of body.huecos) {
      expect(slot.inicio.startsWith(monday)).toBe(true);
      expect(slot.hora >= '16:00' && slot.hora <= '19:30').toBe(true);
      expect(slot.dia).toMatch(/^lunes \d+ de \p{L}+$/u);
    }
    const unknown = await post('huecos', {
      profesionalId: randomUUID(),
    }).expect(200);
    expect(unknown.body).toMatchObject({
      ok: false,
      error: 'PROFESIONAL_NO_DISPONIBLE',
    });
  });

  it('reserva solo tras un sí del paciente, con la nota acordada', async () => {
    const slot = await post('huecos', {
      profesionalId: practitionerId,
      desde: monday,
      dias: 1,
      hora: '17:30',
      tipo: 'revision',
    }).expect(200);
    const near = (slot.body as { huecos: { inicio: string; hora: string }[] })
      .huecos;
    expect(near.map((h) => h.hora)).toEqual(['17:15', '17:30', '17:45']);
    const inicio = near[1].inicio;
    expect(inicio).toBe(`${monday}T17:30:00+01:00`);
    const booking = {
      telefonoWhatsapp: SENDER,
      profesionalId: practitionerId,
      inicio,
      tipo: 'revision',
      nombre: 'Pedro Gómez Ruiz',
      telefono: '611 000 001',
      aseguradoraId: insuranceId,
      motivo: 'Dolor de oído',
    };
    const unconfirmed = await post('citas', {
      ...booking,
      ultimoMensajePaciente: 'El lunes a las 17:30, soy Pedro Gómez Ruiz',
      confirmacionPaciente: 'Sí',
    }).expect(200);
    expect(unconfirmed.body).toMatchObject({
      ok: false,
      error: 'FALTA_CONFIRMACION',
    });

    const booked = await post('citas', {
      ...booking,
      ultimoMensajePaciente: 'Sí, confírmala',
    }).expect(200);
    expect(booked.body).toMatchObject({
      ok: true,
      cita: {
        inicio,
        hora: '17:30',
        profesional: 'Dra. Carmen Prieto',
        paciente: 'Pedro Gómez Ruiz',
      },
    });
    await asTenant(owner, tenants[0].id, async (client) => {
      const {
        rows: [row],
      } = await client.query<{
        notes: string;
        source: string;
        visit: string;
        type: string;
        reminder: string;
        phone: string;
        insurance: string;
        origin: string;
        activity: string;
      }>(
        `SELECT a.notes, a.booking_source AS source, a.whatsapp_visit_type AS visit,
           a.appointment_type_id AS type,
           a.whatsapp_reminder_phone AS reminder, p.phone, p.insurance_entity_id AS insurance,
           p.creation_source AS origin,
           (SELECT kind FROM public.whatsapp_booking_activity w WHERE w.appointment_id = a.id) AS activity
         FROM public.appointments a JOIN public.patients p ON p.id = a.patient_id
         WHERE a.id = $1`,
        [(booked.body as { cita: { id: string } }).cita.id],
      );
      expect(row).toEqual({
        notes:
          'Revisión · Motivo: Dolor de oído\nAseguradora: Adeslas | Tel. contacto: +34611000001\nPedida por WhatsApp (Verania)',
        source: 'whatsapp',
        visit: visitTypeId,
        type: visitTypeId,
        reminder: SENDER,
        phone: '+34 611 000 001',
        insurance: insuranceId,
        origin: 'whatsapp',
        activity: 'booked',
      });
    });

    const taken = await post('citas', {
      ...booking,
      telefonoWhatsapp: OTHER_SENDER,
      telefono: OTHER_SENDER,
      nombre: 'Lucía Martín',
      ultimoMensajePaciente: 'Sí',
    }).expect(200);
    expect(taken.body).toMatchObject({ ok: false, error: 'HUECO_OCUPADO' });
    expect(
      (taken.body as { alternativas: { inicio: string }[] }).alternativas
        .length,
    ).toBeGreaterThan(0);
    expect(
      (taken.body as { alternativas: { inicio: string }[] }).alternativas.map(
        (alternative) => alternative.inicio,
      ),
    ).not.toContain(inicio);
  });

  it('reconoce al paciente por su número de WhatsApp y le deja ver y cancelar sus citas', async () => {
    const known = await post('paciente', { telefonoWhatsapp: SENDER }).expect(
      200,
    );
    expect(known.body).toEqual({
      ok: true,
      existe: true,
      pacientes: [{ nombre: 'Pedro Gómez Ruiz', aseguradora: 'Adeslas' }],
    });
    await post('paciente', { telefonoWhatsapp: '+34611000099' })
      .expect(200)
      .expect({ ok: true, existe: false });

    const list = await post('citas/consultar', {
      telefonoWhatsapp: SENDER,
    }).expect(200);
    const citas = (
      list.body as { citas: { id: string; cancelable: boolean }[] }
    ).citas;
    expect(citas).toHaveLength(1);
    expect(citas[0].cancelable).toBe(true);
    await post('citas/consultar', { telefonoWhatsapp: OTHER_SENDER })
      .expect(200)
      .expect({ ok: true, citas: [] });

    const stranger = await post('citas/cancelar', {
      telefonoWhatsapp: OTHER_SENDER,
      citaId: citas[0].id,
    }).expect(200);
    expect(stranger.body).toMatchObject({
      ok: false,
      error: 'NO_CANCELABLE',
      telefonoRecepcion: '954000000',
    });
    await post('citas/cancelar', {
      telefonoWhatsapp: SENDER,
      citaId: citas[0].id,
    })
      .expect(200)
      .expect({ ok: true });
    await post('citas/consultar', { telefonoWhatsapp: SENDER })
      .expect(200)
      .expect({ ok: true, citas: [] });
  });

  it('envía la respuesta de Verania con el token de la clínica guardado en Mederi', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.ok' }] }), {
        status: 200,
      }),
    );
    await post('responder', {
      telefonoWhatsapp: SENDER,
      texto: '¡Hola! Soy Verania 😊',
    })
      .expect(200)
      .expect({ ok: true, estado: 'sent' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `https://graph.facebook.com/v25.0/${CLINIC_NUMBER}/messages`,
    );
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer clinic-token',
    );
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '34611000001',
      type: 'text',
      text: { body: '¡Hola! Soy Verania 😊' },
    });
    await post('responder', {
      phoneNumberId: OTHER_CLINIC_NUMBER,
      telefonoWhatsapp: SENDER,
      texto: 'x',
    }).expect(403);
    await post('responder', { telefonoWhatsapp: SENDER, texto: '  ' })
      .expect(200)
      .expect((res) =>
        expect(res.body).toMatchObject({
          ok: false,
          error: 'DATOS_NO_VALIDOS',
        }),
      );
  });

  it('acepta la hora sin zona horaria y explica los datos no válidos sin dar error HTTP', async () => {
    const slots = await post('huecos', {
      profesionalId: practitionerId,
      desde: monday,
      dias: 1,
      hora: '10:00',
      tipo: 'revision',
    }).expect(200);
    const slot = (
      slots.body as { huecos: { inicio: string; hora: string }[] }
    ).huecos.find((h) => h.hora === '10:00')!;
    const booked = await post('citas', {
      telefonoWhatsapp: '+34611000003',
      ultimoMensajePaciente: 'Sí',
      profesionalId: practitionerId,
      inicio: slot.inicio.slice(0, 19),
      tipo: 'revision',
      nombre: 'Ana Ruiz',
      telefono: '+34611000003',
      aseguradoraId: 'NINGUNA',
      motivo: 'Control',
    }).expect(200);
    expect(booked.body).toMatchObject({
      ok: true,
      cita: { inicio: slot.inicio, hora: '10:00' },
    });
    const invalid = await post('citas', {
      telefonoWhatsapp: '+34611000003',
      ultimoMensajePaciente: 'Sí',
      profesionalId: practitionerId,
      inicio: 'lunes a las 10',
      tipo: 'Revisión',
      nombre: 'Ana Ruiz',
      telefono: '+34611000003',
      aseguradoraId: 'NINGUNA',
      motivo: 'Control',
    }).expect(200);
    expect(invalid.body).toMatchObject({
      ok: false,
      error: 'DATOS_NO_VALIDOS',
    });
    expect((invalid.body as { mensaje: string }).mensaje).toContain(
      'NO se ha creado',
    );
  });
});
