import type { Server } from 'node:http';
import { createHash } from 'node:crypto';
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

interface Day {
  weekday: number;
  slots: { startTime: string; endTime: string }[];
}
interface Absence {
  id?: string;
  practitionerId: string | null;
  startsOn: string;
  endsOn: string;
  startTime: string | null;
  endTime: string | null;
  reason?: string | null;
}
interface Period {
  id?: string;
  practitionerId: string | null;
  startsOn: string;
  endsOn: string;
  days: Day[];
}
interface Schedules {
  days?: Day[];
  practitioners: { practitionerId: string; days: Day[] }[];
  periods: Period[];
  absences: Absence[];
}
interface Roster {
  month: string;
  days: {
    date: string;
    closures: {
      startTime: string | null;
      endTime: string | null;
      holiday: string | null;
    }[];
  }[];
  practitioners: {
    practitionerId: string;
    firstName: string;
    days: {
      date: string;
      slots: { startTime: string; endTime: string }[];
      period: boolean;
      absences: { startTime: string | null; endTime: string | null }[];
    }[];
  }[];
}

const PASSWORD = 'PractitionerSchedules1!';
const WHATSAPP_TOKEN = 'test_' + 'b'.repeat(48);

const week = (slots: Record<number, [string, string][]>): Day[] =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: (slots[weekday] ?? []).map(([startTime, endTime]) => ({
      startTime,
      endTime,
    })),
  }));

// Un lunes a más de dos semanas y los días siguientes: 0 = lunes.
const monday = new Date();
monday.setUTCDate(
  monday.getUTCDate() + 14 + ((8 - monday.getUTCDay()) % 7 || 7),
);
const dayKey = (offset: number) => {
  const date = new Date(monday);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

describe('Horario por profesional y ausencias', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  let doctor: string;
  let colleague: string;
  let reception: string;
  let foreigner: string;
  let admin: string;
  let adminB: string;
  let doctorToken: string;
  let receptionToken: string;
  // Administra la clínica pero no pasa consulta.
  let managerToken: string;

  // El instante de una hora de Madrid, preguntándole a Postgres por el huso.
  const at = async (date: string, time: string) => {
    const { rows } = await owner.query<{ instant: Date }>(
      `SELECT ($1::timestamp AT TIME ZONE 'Europe/Madrid') AS instant`,
      [`${date} ${time}`],
    );
    return rows[0].instant.toISOString();
  };
  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    token = admin,
  ) => request(server)[method](path).set('Authorization', `Bearer ${token}`);
  const book = async (
    practitionerId: string,
    date: string,
    time: string,
    token = admin,
  ) =>
    call('post', `/patients/${tenantA.patientId}/appointments`, token).send({
      scheduledAt: await at(date, time),
      durationMinutes: 30,
      practitionerId,
    });
  const message = (res: { body: unknown }) =>
    (res.body as { message: string }).message;

  beforeAll(async () => {
    owner = ownerPool();
    [tenantA, tenantB] = await createTestTenants(owner);
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const run = Date.now();
    const addUser = async (tenant: TestTenant, name: string, role: string) => {
      const email = `${name}-${run}@rls-test.local`;
      const { rows } = await owner.query<{ id: string }>(
        `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, 'Horarios') RETURNING id`,
        [tenant.id, email, hash, role, name],
      );
      return { id: rows[0].id, email };
    };
    const doctorUser = await addUser(tenantA, 'doctora', 'profesional');
    const receptionUser = await addUser(tenantA, 'recepcion', 'recepcion');
    const managerUser = await addUser(tenantA, 'gestora', 'admin');
    doctor = doctorUser.id;
    reception = receptionUser.id;
    colleague = (await addUser(tenantA, 'colega', 'profesional')).id;
    foreigner = (await addUser(tenantB, 'ajena', 'profesional')).id;

    process.env.WHATSAPP_BOOKING_TENANT_ID = tenantA.id;
    process.env.WHATSAPP_BOOKING_TOKEN_SHA256 = createHash('sha256')
      .update(WHATSAPP_TOKEN)
      .digest('hex');
    process.env.WHATSAPP_BOOKING_PRACTITIONERS = `${doctor},${colleague}`;
    process.env.WHATSAPP_BOOKING_ALLOWED_PHONES = '+34600123456';
    await owner.query(
      `INSERT INTO iam.whatsapp_booking_settings
         (tenant_id, platform_enabled, clinic_enabled, horizon_days, practitioner_ids)
       VALUES ($1, true, true, 60, $2::uuid[])`,
      [tenantA.id, [doctor, colleague]],
    );

    app = await createTestApp();
    server = app.getHttpServer() as Server;
    const login = async (identifier: string, password: string) => {
      const res = await request(server)
        .post('/auth/login')
        .send({ identifier, password })
        .expect(200);
      return (res.body as { accessToken: string }).accessToken;
    };
    admin = await login(tenantA.userEmail, tenantA.userPassword);
    adminB = await login(tenantB.userEmail, tenantB.userPassword);
    doctorToken = await login(doctorUser.email, PASSWORD);
    receptionToken = await login(receptionUser.email, PASSWORD);
    managerToken = await login(managerUser.email, PASSWORD);

    // La clínica abre de lunes a viernes, mañana y tarde.
    const split: [string, string][] = [
      ['09:00', '13:00'],
      ['16:00', '20:00'],
    ];
    await call('patch', '/settings/schedule')
      .send({
        days: week({ 0: split, 1: split, 2: split, 3: split, 4: split }),
      })
      .expect(200);
  }, 30000);

  afterAll(async () => {
    await app?.close();
    if (tenantA) await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner?.end();
    delete process.env.WHATSAPP_BOOKING_TENANT_ID;
    delete process.env.WHATSAPP_BOOKING_TOKEN_SHA256;
    delete process.env.WHATSAPP_BOOKING_PRACTITIONERS;
    delete process.env.WHATSAPP_BOOKING_ALLOWED_PHONES;
  });

  beforeEach(async () => {
    await owner.query(
      `DELETE FROM iam.practitioner_hours WHERE tenant_id = ANY($1::uuid[])`,
      [[tenantA.id, tenantB.id]],
    );
    await owner.query(
      `DELETE FROM iam.practitioner_schedule_periods WHERE tenant_id = ANY($1::uuid[])`,
      [[tenantA.id, tenantB.id]],
    );
    await owner.query(
      `DELETE FROM iam.schedule_absences WHERE tenant_id = ANY($1::uuid[])`,
      [[tenantA.id, tenantB.id]],
    );
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      await client.query(`DELETE FROM public.appointments`);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  // Solo lunes y miércoles por la mañana.
  const OWN = week({ 0: [['09:00', '12:00']], 2: [['09:00', '12:00']] });
  const setOwn = (days = OWN, id = doctor) =>
    call('put', `/settings/practitioner-schedules/${id}`).send({ days });

  it('sin nada configurado, todos siguen el horario de la clínica', async () => {
    const res = await call('get', '/settings/schedule').expect(200);
    const body = res.body as Schedules;
    expect(body.practitioners).toEqual([]);
    expect(body.absences).toEqual([]);
    expect((await book(doctor, dayKey(1), '17:00')).status).toBe(201);
    const outside = await call('get', '/appointments/outside-schedule');
    expect(outside.body).toEqual([]);
  });

  it('con horario propio solo se le da cita cuando pasa consulta', async () => {
    const saved = await setOwn().expect(200);
    expect((saved.body as Schedules).practitioners).toEqual([
      { practitionerId: doctor, days: OWN },
    ]);

    expect((await book(doctor, dayKey(0), '09:00')).status).toBe(201);
    const tuesday = await book(doctor, dayKey(1), '09:00');
    expect(tuesday.status).toBe(400);
    expect(message(tuesday)).toContain('no pasa consulta a esa hora');
    expect((await book(doctor, dayKey(0), '17:00')).status).toBe(400);
    // A los demás no les afecta.
    expect((await book(colleague, dayKey(1), '09:00')).status).toBe(201);

    // Y al quitarlo vuelve a seguir el de la clínica.
    const reset = await call(
      'delete',
      `/settings/practitioner-schedules/${doctor}`,
    ).expect(200);
    expect((reset.body as Schedules).practitioners).toEqual([]);
    expect((await book(doctor, dayKey(1), '09:00')).status).toBe(201);
  });

  // Fase 4 · «Otra hora»: urgencia fuera de horario, registrada como tal.
  it('una urgencia se da fuera de horario y queda registrada como tal', async () => {
    await setOwn().expect(200);
    const urgent = (date: string, time: string, token = admin) =>
      at(date, time).then((scheduledAt) =>
        call('post', `/patients/${tenantA.patientId}/appointments`, token).send(
          {
            scheduledAt,
            durationMinutes: 30,
            practitionerId: doctor,
            outOfHoursUrgent: true,
          },
        ),
      );

    // Martes no pasa consulta: sin la marca se rechaza, con ella se da.
    expect((await book(doctor, dayKey(1), '09:00')).status).toBe(400);
    const res = await urgent(dayKey(1), '09:00');
    expect(res.status).toBe(201);
    const created = res.body as { id: string; outOfHoursUrgent: boolean };
    expect(created.outOfHoursUrgent).toBe(true);
    // También el propio profesional, y en sábado (la clínica cierra).
    const own = await urgent(dayKey(5), '10:00', doctorToken);
    expect(own.status).toBe(201);
    expect((own.body as { outOfHoursUrgent: boolean }).outOfHoursUrgent).toBe(
      true,
    );

    // No salta el solape con otra cita.
    expect((await urgent(dayKey(1), '09:15')).status).toBe(409);
    // Dentro de su horario no es ninguna excepción.
    const normal = await urgent(dayKey(0), '09:00');
    expect(normal.status).toBe(201);
    expect(
      (normal.body as { outOfHoursUrgent: boolean }).outOfHoursUrgent,
    ).toBe(false);

    // No sale entre las citas por recolocar.
    const outside = await call(
      'get',
      '/appointments/outside-schedule',
      receptionToken,
    ).expect(200);
    expect((outside.body as { id: string }[]).map((r) => r.id)).not.toContain(
      created.id,
    );

    // Al retocarla sigue siendo urgencia; movida a su horario, deja de serlo.
    const longer = await call('patch', `/appointments/${created.id}`)
      .send({ durationMinutes: 45 })
      .expect(200);
    expect(
      (longer.body as { outOfHoursUrgent: boolean }).outOfHoursUrgent,
    ).toBe(true);
    const moved = await call('patch', `/appointments/${created.id}`)
      .send({ scheduledAt: await at(dayKey(2), '10:00') })
      .expect(200);
    expect((moved.body as { outOfHoursUrgent: boolean }).outOfHoursUrgent).toBe(
      false,
    );
    // Y ya no se puede volver a sacar de horario sin pedirlo.
    await call('patch', `/appointments/${created.id}`)
      .send({ scheduledAt: await at(dayKey(1), '10:00') })
      .expect(400);
  });

  it('cambiar solo de profesional también mira su horario', async () => {
    await setOwn().expect(200);
    const created = await book(colleague, dayKey(1), '09:00');
    const { id } = created.body as { id: string };
    await call('patch', `/appointments/${id}`)
      .send({ practitionerId: doctor })
      .expect(400);
  });

  it('no acepta un horario vacío, solapado o fuera del de la clínica', async () => {
    expect(message(await setOwn(week({})).expect(400))).toContain(
      'al menos un día',
    );
    await setOwn(
      week({
        0: [
          ['09:00', '12:00'],
          ['11:00', '13:00'],
        ],
      }),
    ).expect(400);
    expect(
      message(await setOwn(week({ 0: [['09:00', '15:00']] })).expect(400)),
    ).toContain('El lunes la clínica solo abre');
    expect(
      message(await setOwn(week({ 6: [['09:00', '12:00']] })).expect(400)),
    ).toContain('no abre el domingo');
  });

  it('las ausencias bloquean a su profesional y los cierres a todos', async () => {
    await call('post', '/settings/absences')
      .send({
        practitionerId: doctor,
        startsOn: dayKey(0),
        endsOn: dayKey(1),
        reason: 'Vacaciones',
      })
      .expect(201);
    const absent = await book(doctor, dayKey(1), '10:00');
    expect(absent.status).toBe(400);
    expect(message(absent)).toContain('está ausente');
    expect((await book(colleague, dayKey(1), '10:00')).status).toBe(201);
    expect((await book(doctor, dayKey(2), '10:00')).status).toBe(201);

    const closure = await call('post', '/settings/absences')
      .send({ startsOn: dayKey(3), endsOn: dayKey(3), reason: 'Festivo' })
      .expect(201);
    const closed = await book(colleague, dayKey(3), '10:00');
    expect(closed.status).toBe(400);
    expect(message(closed)).toContain('La clínica está cerrada');

    const id = (closure.body as Schedules).absences.find(
      (a) => a.practitionerId === null,
    )?.id;
    await call('delete', `/settings/absences/${id}`).expect(200);
    expect((await book(colleague, dayKey(3), '10:00')).status).toBe(201);
    await call('delete', `/settings/absences/${id}`).expect(404);
  });

  it('una ausencia de unas horas solo quita esas horas', async () => {
    await call('post', '/settings/absences')
      .send({
        practitionerId: doctor,
        startsOn: dayKey(0),
        endsOn: dayKey(0),
        startTime: '10:00',
        endTime: '11:00',
      })
      .expect(201);
    expect((await book(doctor, dayKey(0), '09:45')).status).toBe(400);
    expect((await book(doctor, dayKey(0), '09:30')).status).toBe(201);
    expect((await book(doctor, dayKey(0), '11:00')).status).toBe(201);
  });

  it.each([
    [
      'el final antes del principio',
      { startsOn: dayKey(2), endsOn: dayKey(1) },
    ],
    ['fechas pasadas', { startsOn: '2020-01-01', endsOn: '2020-01-02' }],
    ['un día que no existe', { startsOn: '2030-02-31', endsOn: '2030-03-01' }],
    [
      'una sola hora',
      { startsOn: dayKey(1), endsOn: dayKey(1), startTime: '10:00' },
    ],
    [
      'las horas al revés',
      {
        startsOn: dayKey(1),
        endsOn: dayKey(1),
        startTime: '11:00',
        endTime: '10:00',
      },
    ],
  ])('no acepta una ausencia con %s', async (_name, body) => {
    await call('post', '/settings/absences').send(body).expect(400);
  });

  it('solo administración edita, y cada clínica lo suyo', async () => {
    const absence = { startsOn: dayKey(0), endsOn: dayKey(0) };
    for (const token of [doctorToken, receptionToken]) {
      await call('get', '/settings/practitioner-schedules', token).expect(403);
      await call('put', `/settings/practitioner-schedules/${doctor}`, token)
        .send({ days: OWN })
        .expect(403);
      await call(
        'delete',
        `/settings/practitioner-schedules/${doctor}`,
        token,
      ).expect(403);
      await call('post', '/settings/absences', token).send(absence).expect(403);
    }

    await setOwn(OWN, foreigner).expect(404);
    await setOwn(OWN, reception).expect(404);
    await call('post', '/settings/absences')
      .send({ ...absence, practitionerId: foreigner })
      .expect(404);

    await setOwn().expect(200);
    const created = await call('post', '/settings/absences')
      .send(absence)
      .expect(201);
    const id = (created.body as Schedules).absences[0].id;
    await call('delete', `/settings/absences/${id}`, adminB).expect(404);
    await call(
      'delete',
      `/settings/practitioner-schedules/${doctor}`,
      adminB,
    ).expect(200);
    const others = await call(
      'get',
      '/settings/practitioner-schedules',
      adminB,
    ).expect(200);
    expect(others.body).toEqual({
      practitioners: [],
      periods: [],
      absences: [],
    });
    const own = await call('get', '/settings/practitioner-schedules');
    expect((own.body as Schedules).practitioners).toHaveLength(1);
    expect((own.body as Schedules).absences).toHaveLength(1);
  });

  it('la Agenda recibe la disponibilidad sin motivos, y un profesional solo la suya', async () => {
    await setOwn().expect(200);
    await setOwn(week({ 4: [['16:00', '18:00']] }), colleague).expect(200);
    for (const [practitionerId, reason] of [
      [doctor, 'Baja médica'],
      [colleague, 'Permiso'],
    ]) {
      await call('post', '/settings/absences')
        .send({
          practitionerId,
          startsOn: dayKey(0),
          endsOn: dayKey(0),
          reason,
        })
        .expect(201);
    }

    const forReception = (
      await call('get', '/settings/schedule', receptionToken).expect(200)
    ).body as Schedules;
    expect(forReception.practitioners).toHaveLength(2);
    expect(forReception.absences).toHaveLength(2);
    expect(JSON.stringify(forReception)).not.toContain('Baja');

    const forDoctor = (
      await call('get', '/settings/schedule', doctorToken).expect(200)
    ).body as Schedules;
    expect(forDoctor.days).toEqual(OWN);
    expect(forDoctor.practitioners).toEqual([]);
    expect(forDoctor.absences).toEqual([
      {
        practitionerId: null,
        startsOn: dayKey(0),
        endsOn: dayKey(0),
        startTime: null,
        endTime: null,
      },
    ]);
  });

  // Una ausencia ya terminada no hace falta para dar cita, pero sin ella la
  // semana pasada de la Agenda enseñaba un festivo como día abierto.
  it('con «from», la Agenda recibe también lo que ya ha terminado', async () => {
    const past = '2020-12-25';
    await owner.query(
      `INSERT INTO iam.schedule_absences
         (tenant_id, user_id, starts_on, ends_on, reason, holiday_scope)
       VALUES ($1, NULL, $2, $2, 'Navidad', 'national')`,
      [tenantA.id, past],
    );
    const days = (res: { body: unknown }) =>
      (res.body as Schedules).absences.map((a) => a.startsOn);
    try {
      expect(days(await call('get', '/settings/schedule'))).not.toContain(past);
      for (const token of [admin, receptionToken, doctorToken]) {
        const res = await call(
          'get',
          '/settings/schedule?from=2020-12-21',
          token,
        ).expect(200);
        expect(days(res)).toContain(past);
      }
      expect(
        days(await call('get', '/settings/schedule?from=2020-12-26')),
      ).not.toContain(past);
      await call('get', '/settings/schedule?from=2020-02-31').expect(400);
      // La otra clínica no lo ve.
      expect(
        days(await call('get', '/settings/schedule?from=2020-12-21', adminB)),
      ).not.toContain(past);
    } finally {
      await owner.query(
        `DELETE FROM iam.schedule_absences
          WHERE tenant_id = $1 AND starts_on = $2`,
        [tenantA.id, past],
      );
    }
  });

  it('si la clínica recorta su horario, recorta también el propio', async () => {
    const split: [string, string][] = [
      ['09:00', '13:00'],
      ['16:00', '20:00'],
    ];
    await setOwn().expect(200);
    await call('patch', '/settings/schedule')
      .send({ days: week({ 0: [['10:00', '13:00']], 2: split }) })
      .expect(200);
    const res = (await call('get', '/settings/schedule')).body as Schedules;
    expect(res.practitioners[0].days[0].slots).toEqual([
      { startTime: '10:00', endTime: '12:00' },
    ]);
    await call('patch', '/settings/schedule')
      .send({
        days: week({ 0: split, 1: split, 2: split, 3: split, 4: split }),
      })
      .expect(200);
  });

  it('lista las citas que se quedan fuera y deja completarlas', async () => {
    const kept = await book(doctor, dayKey(0), '09:00');
    const offDay = await book(doctor, dayKey(1), '09:00');
    const holiday = await book(colleague, dayKey(2), '09:00');
    const cancelled = await book(doctor, dayKey(1), '12:00');
    await call(
      'patch',
      `/appointments/${(cancelled.body as { id: string }).id}`,
    )
      .send({ status: 'cancelled' })
      .expect(200);
    expect(kept.status).toBe(201);

    await setOwn().expect(200);
    await call('post', '/settings/absences')
      .send({
        practitionerId: colleague,
        startsOn: dayKey(2),
        endsOn: dayKey(2),
      })
      .expect(201);

    await call('get', '/appointments/outside-schedule', doctorToken).expect(
      403,
    );
    const res = await call(
      'get',
      '/appointments/outside-schedule',
      receptionToken,
    ).expect(200);
    const rows = res.body as Record<string, unknown>[];
    const offDayId = (offDay.body as { id: string }).id;
    expect(rows.map((r) => [r.id, r.reason])).toEqual([
      [offDayId, 'practitioner-hours'],
      [(holiday.body as { id: string }).id, 'absence'],
    ]);
    expect(rows[0]).toMatchObject({
      patientName: tenantA.patientName,
      practitionerId: doctor,
      practitionerName: 'doctora Horarios',
      status: 'scheduled',
    });
    expect(
      (await call('get', '/appointments/outside-schedule', adminB)).body,
    ).toEqual([]);

    // El formulario de edición reenvía la misma hora.
    await call('patch', `/appointments/${offDayId}`)
      .send({
        scheduledAt: await at(dayKey(1), '09:00'),
        durationMinutes: 30,
        practitionerId: doctor,
        status: 'completed',
      })
      .expect(200);
  });

  it('WhatsApp ofrece y acepta solo esas mismas horas', async () => {
    const slots = async (practitionerId: string, date: string) => {
      const res = await request(server)
        .get('/integrations/whatsapp-booking/slots')
        .query({ practitionerId, date })
        .set('Authorization', `Bearer ${WHATSAPP_TOKEN}`)
        .expect(200);
      return (res.body as { scheduledAt: string }[]).map((s) => s.scheduledAt);
    };
    const bookByWhatsapp = (scheduledAt: string, key: string) =>
      request(server)
        .post('/integrations/whatsapp-booking/appointments')
        .set('Authorization', `Bearer ${WHATSAPP_TOKEN}`)
        .set('Idempotency-Key', key)
        .send({
          practitionerId: doctor,
          scheduledAt,
          firstName: 'Paciente',
          lastName: 'Ficticio',
          dateOfBirth: '1990-01-01',
          phone: '+34600123456',
        });

    // 09-13 y 16-20, cada cuarto de hora y acabando dentro.
    expect(await slots(doctor, dayKey(1))).toHaveLength(30);

    await setOwn().expect(200);
    expect(await slots(doctor, dayKey(1))).toEqual([]);
    expect(await slots(colleague, dayKey(1))).toHaveLength(30);
    const mondaySlots = await slots(doctor, dayKey(0));
    expect(mondaySlots).toHaveLength(11);
    expect(mondaySlots[0]).toBe(await at(dayKey(0), '09:00'));
    expect(mondaySlots[10]).toBe(await at(dayKey(0), '11:30'));

    await call('post', '/settings/absences')
      .send({
        practitionerId: doctor,
        startsOn: dayKey(0),
        endsOn: dayKey(0),
        startTime: '10:00',
        endTime: '11:00',
      })
      .expect(201);
    const around = await slots(doctor, dayKey(0));
    expect(around).toEqual(
      await Promise.all(
        ['09:00', '09:15', '09:30', '11:00', '11:15', '11:30'].map((time) =>
          at(dayKey(0), time),
        ),
      ),
    );
    await bookByWhatsapp(await at(dayKey(0), '10:15'), 'fuera-1').expect(409);
    await bookByWhatsapp(await at(dayKey(1), '10:00'), 'fuera-2').expect(409);
    await bookByWhatsapp(around[0], 'dentro-1').expect(201);

    await call('post', '/settings/absences')
      .send({ startsOn: dayKey(0), endsOn: dayKey(4) })
      .expect(201);
    expect(await slots(colleague, dayKey(1))).toEqual([]);
    const dates = await request(server)
      .get('/integrations/whatsapp-booking/dates')
      .query({ practitionerId: doctor })
      .set('Authorization', `Bearer ${WHATSAPP_TOKEN}`)
      .expect(200);
    expect(dates.body).not.toContain(dayKey(0));
    expect(dates.body).toContain(dayKey(7));
  });

  // Fase 4 · un festivo cierra el día a todos: API, Agenda y WhatsApp.
  it('un festivo cierra el día en la API, la Agenda y WhatsApp', async () => {
    const slots = async (date: string) => {
      const res = await request(server)
        .get('/integrations/whatsapp-booking/slots')
        .query({ practitionerId: colleague, date })
        .set('Authorization', `Bearer ${WHATSAPP_TOKEN}`)
        .expect(200);
      return res.body as unknown[];
    };
    expect(await slots(dayKey(1))).toHaveLength(30);
    await call('post', '/settings/holidays')
      .send({ date: dayKey(1), name: 'Fiesta local' })
      .expect(201);

    expect(await slots(dayKey(1))).toEqual([]);
    const booked = await book(colleague, dayKey(1), '10:00');
    expect(booked.status).toBe(400);
    expect(message(booked)).toContain('cerrada');

    const agenda = await call('get', '/settings/schedule', doctorToken).expect(
      200,
    );
    expect((agenda.body as Schedules).absences).toContainEqual(
      expect.objectContaining({
        startsOn: dayKey(1),
        practitionerId: null,
        holiday: 'Fiesta local',
      }),
    );
    // No sale entre las vacaciones y ausencias, que tienen su lista.
    const own = await call('get', '/settings/practitioner-schedules').expect(
      200,
    );
    expect((own.body as Schedules).absences).toEqual([]);
  });

  it('eliminar a un profesional se lleva su horario y sus ausencias', async () => {
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
       VALUES ($1, $2, 'unused', 'profesional', 'Temporal', 'Horarios') RETURNING id`,
      [tenantA.id, `temporal-${Date.now()}@rls-test.local`],
    );
    await setOwn(OWN, rows[0].id).expect(200);
    await call('post', '/settings/absences')
      .send({
        practitionerId: rows[0].id,
        startsOn: dayKey(0),
        endsOn: dayKey(0),
      })
      .expect(201);
    await call('delete', `/users/${rows[0].id}`).expect(204);
    const left = await call('get', '/settings/practitioner-schedules');
    expect(left.body).toEqual({ practitioners: [], periods: [], absences: [] });
  });

  // Fase 4 · turnos que cambian por fechas.
  // Lunes y miércoles por la tarde, solo la semana siguiente.
  const AFTERNOONS = week({ 0: [['16:00', '20:00']], 2: [['16:00', '20:00']] });
  const addPeriod = (
    startsOn = dayKey(7),
    endsOn = dayKey(13),
    days = AFTERNOONS,
    id = doctor,
  ) =>
    call('post', `/settings/practitioner-schedules/${id}/periods`).send({
      startsOn,
      endsOn,
      days,
    });

  it('un turno por fechas manda esos días en la API, la Agenda y WhatsApp', async () => {
    await setOwn().expect(200);
    const created = await addPeriod().expect(201);
    expect((created.body as Schedules).periods).toEqual([
      {
        id: expect.any(String) as string,
        practitionerId: doctor,
        startsOn: dayKey(7),
        endsOn: dayKey(13),
        days: AFTERNOONS,
      },
    ]);
    // El horario de siempre sigue igual.
    expect((created.body as Schedules).practitioners).toEqual([
      { practitionerId: doctor, days: OWN },
    ]);

    // Antes y después del turno, de mañanas; durante, de tardes.
    expect((await book(doctor, dayKey(0), '10:00')).status).toBe(201);
    const outside = await book(doctor, dayKey(7), '10:00');
    expect(outside.status).toBe(400);
    expect(message(outside)).toContain('no pasa consulta a esa hora');
    expect((await book(doctor, dayKey(7), '17:00')).status).toBe(201);
    expect((await book(doctor, dayKey(14), '10:00')).status).toBe(201);
    // A los demás no les afecta.
    expect((await book(colleague, dayKey(7), '10:00')).status).toBe(201);

    const forDoctor = (
      await call('get', '/settings/schedule', doctorToken).expect(200)
    ).body as Schedules;
    expect(forDoctor.days).toEqual(OWN);
    expect(forDoctor.periods).toEqual([
      {
        practitionerId: doctor,
        startsOn: dayKey(7),
        endsOn: dayKey(13),
        days: AFTERNOONS,
      },
    ]);
    const forReception = (
      await call('get', '/settings/schedule', receptionToken).expect(200)
    ).body as Schedules;
    expect(forReception.periods).toHaveLength(1);

    const slots = async (date: string) => {
      const res = await request(server)
        .get('/integrations/whatsapp-booking/slots')
        .query({ practitionerId: doctor, date })
        .set('Authorization', `Bearer ${WHATSAPP_TOKEN}`)
        .expect(200);
      return (res.body as { scheduledAt: string }[]).map((s) => s.scheduledAt);
    };
    const before = await slots(dayKey(2));
    expect(before[0]).toBe(await at(dayKey(2), '09:00'));
    const during = await slots(dayKey(9));
    expect(during).toHaveLength(15);
    expect(during[0]).toBe(await at(dayKey(9), '16:00'));
    // Un día sin tramos en su turno no pasa consulta, aunque el de siempre sí.
    await addPeriod(
      dayKey(21),
      dayKey(21),
      week({ 1: [['09:00', '13:00']] }),
    ).expect(201);
    expect(await slots(dayKey(21))).toEqual([]);
  });

  it('no deja solapar turnos y permite cambiarlos y quitarlos', async () => {
    const created = await addPeriod().expect(201);
    const id = (created.body as Schedules).periods[0].id as string;

    const overlap = await addPeriod(dayKey(13), dayKey(20)).expect(400);
    expect(message(overlap)).toContain('Ya tiene otro turno');
    await addPeriod(dayKey(13), dayKey(7)).expect(400);
    await addPeriod(dayKey(14), dayKey(20), week({})).expect(400);
    await addPeriod(
      dayKey(14),
      dayKey(20),
      week({ 5: [['09:00', '13:00']] }),
    ).expect(400);
    // Otra persona sí puede tener turno esas mismas fechas.
    await addPeriod(dayKey(7), dayKey(13), AFTERNOONS, colleague).expect(201);

    const moved = await call('put', `/settings/schedule-periods/${id}`)
      .send({ startsOn: dayKey(14), endsOn: dayKey(20), days: OWN })
      .expect(200);
    expect(
      (moved.body as Schedules).periods.find((p) => p.id === id),
    ).toMatchObject({ startsOn: dayKey(14), endsOn: dayKey(20), days: OWN });

    // Volver al horario de la clínica no se lleva los turnos por fechas.
    await setOwn().expect(200);
    const reset = await call(
      'delete',
      `/settings/practitioner-schedules/${doctor}`,
    ).expect(200);
    expect((reset.body as Schedules).practitioners).toEqual([]);
    expect((reset.body as Schedules).periods).toHaveLength(2);

    await call('delete', `/settings/schedule-periods/${id}`).expect(200);
    await call('delete', `/settings/schedule-periods/${id}`).expect(404);
    const { rows } = await owner.query(
      `SELECT 1 FROM iam.practitioner_hours WHERE period_id = $1`,
      [id],
    );
    expect(rows).toEqual([]);
  });

  it('solo administración edita los turnos, y cada clínica los suyos', async () => {
    const created = await addPeriod().expect(201);
    const id = (created.body as Schedules).periods[0].id as string;
    const body = { startsOn: dayKey(7), endsOn: dayKey(13), days: AFTERNOONS };
    for (const token of [doctorToken, receptionToken]) {
      await call(
        'post',
        `/settings/practitioner-schedules/${doctor}/periods`,
        token,
      )
        .send(body)
        .expect(403);
      await call('put', `/settings/schedule-periods/${id}`, token)
        .send(body)
        .expect(403);
      await call('delete', `/settings/schedule-periods/${id}`, token).expect(
        403,
      );
    }
    await addPeriod(dayKey(14), dayKey(20), AFTERNOONS, foreigner).expect(404);
    await addPeriod(dayKey(14), dayKey(20), AFTERNOONS, reception).expect(404);
    await call('put', `/settings/schedule-periods/${id}`, adminB)
      .send(body)
      .expect(404);
    await call('delete', `/settings/schedule-periods/${id}`, adminB).expect(
      404,
    );
    const others = await call(
      'get',
      '/settings/practitioner-schedules',
      adminB,
    ).expect(200);
    expect((others.body as Schedules).periods).toEqual([]);
  });

  it('el cuadrante del mes es para administración y recepción, sin motivos', async () => {
    const month = dayKey(7).slice(0, 7);
    await setOwn().expect(200);
    await addPeriod(dayKey(7), dayKey(7)).expect(201);
    await call('post', '/settings/absences')
      .send({
        practitionerId: colleague,
        startsOn: dayKey(7),
        endsOn: dayKey(7),
        startTime: '16:00',
        endTime: '18:00',
        reason: 'Baja médica',
      })
      .expect(201);
    await call('post', '/settings/absences')
      .send({ startsOn: dayKey(8), endsOn: dayKey(8), reason: 'Inventario' })
      .expect(201);

    for (const token of [admin, managerToken, receptionToken]) {
      await call('get', `/settings/roster?month=${month}`, token).expect(200);
    }
    await call('get', `/settings/roster?month=${month}`, doctorToken).expect(
      403,
    );
    await call('get', '/settings/roster?month=2027-13', admin).expect(400);

    const roster = (
      await call('get', `/settings/roster?month=${month}`, receptionToken)
    ).body as Roster;
    expect(roster.month).toBe(month);
    expect(JSON.stringify(roster)).not.toMatch(/Baja|Inventario/);
    const names = roster.practitioners.map((p) => p.practitionerId);
    expect(names).toEqual(expect.arrayContaining([doctor, colleague]));
    expect(names).not.toContain(reception);
    expect(names).not.toContain(foreigner);

    const dayOf = (id: string, date: string) =>
      roster.practitioners
        .find((p) => p.practitionerId === id)
        ?.days.find((d) => d.date === date);
    expect(dayOf(doctor, dayKey(7))).toEqual({
      date: dayKey(7),
      slots: [{ startTime: '16:00', endTime: '20:00' }],
      period: true,
      absences: [],
    });
    expect(dayOf(colleague, dayKey(7))?.absences).toEqual([
      { startTime: '16:00', endTime: '18:00' },
    ]);
    if (dayKey(8).startsWith(month)) {
      expect(roster.days.find((d) => d.date === dayKey(8))?.closures).toEqual([
        { startTime: null, endTime: null, holiday: null },
      ]);
    }

    // Cada clínica ve solo a los suyos.
    const other = (await call('get', `/settings/roster?month=${month}`, adminB))
      .body as Roster;
    expect(other.practitioners.map((p) => p.practitionerId)).not.toContain(
      doctor,
    );
  });

  it('«Mi horario» es solo el suyo y solo para quien pasa consulta', async () => {
    const month = dayKey(7).slice(0, 7);
    await addPeriod(dayKey(7), dayKey(7)).expect(201);
    await call('post', '/settings/absences')
      .send({
        practitionerId: colleague,
        startsOn: dayKey(7),
        endsOn: dayKey(7),
        reason: 'Baja médica',
      })
      .expect(201);

    const mine = (
      await call(
        'get',
        `/settings/my-schedule?month=${month}`,
        doctorToken,
      ).expect(200)
    ).body as Roster;
    expect(mine.practitioners.map((p) => p.practitionerId)).toEqual([doctor]);
    expect(
      mine.practitioners[0].days.find((d) => d.date === dayKey(7)),
    ).toMatchObject({ period: true, absences: [] });
    expect(JSON.stringify(mine)).not.toContain('Baja');

    // El administrador de prueba pasa consulta.
    const adminOwn = (
      await call('get', `/settings/my-schedule?month=${month}`).expect(200)
    ).body as Roster;
    expect(adminOwn.practitioners).toHaveLength(1);
    expect(adminOwn.practitioners[0].practitionerId).not.toBe(doctor);

    await call(
      'get',
      `/settings/my-schedule?month=${month}`,
      managerToken,
    ).expect(403);
    await call(
      'get',
      `/settings/my-schedule?month=${month}`,
      receptionToken,
    ).expect(403);
  });
});
