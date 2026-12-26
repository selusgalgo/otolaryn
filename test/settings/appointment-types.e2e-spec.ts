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

interface AppointmentTypeView {
  id: string;
  name: string;
  durationMinutes: number;
  practitionerIds: string[];
  whatsapp: boolean;
}

const PASSWORD = 'AppointmentTypes-Passw0rd!';

describe('Tipos de cita', () => {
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
  let otherDoctorId: string;
  let receptionId: string;

  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    token = admin,
  ) => request(server)[method](path).set('Authorization', `Bearer ${token}`);
  const types = (res: { body: unknown }) => res.body as AppointmentTypeView[];
  const named = (list: AppointmentTypeView[], name: string) =>
    list.find((t) => t.name === name);
  const message = (res: { body: unknown }) =>
    (res.body as { message: string }).message;
  const addType = async (body: Partial<AppointmentTypeView>, expected = 201) =>
    call('post', '/settings/appointment-types')
      .send({
        durationMinutes: 30,
        practitionerIds: [],
        whatsapp: false,
        ...body,
      })
      .expect(expected);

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
         VALUES ($1, $2, $3, $4, $5, 'Tipos') RETURNING id`,
        [tenantA.id, email, hash, role, name],
      );
      return { id: rows[0].id, email };
    };
    const receptionUser = await addUser('recepcion', 'recepcion');
    const doctorUser = await addUser('doctora', 'profesional');
    const otherDoctor = await addUser('doctor', 'profesional');
    receptionId = receptionUser.id;
    doctorId = doctorUser.id;
    otherDoctorId = otherDoctor.id;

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

  it('administración los crea, cambia y quita; los nombres no se repiten', async () => {
    const created = types(
      await addType({ name: 'Primera visita', durationMinutes: 40 }),
    );
    const first = named(created, 'Primera visita')!;
    expect(first).toMatchObject({
      durationMinutes: 40,
      practitionerIds: [],
      whatsapp: false,
    });

    expect(
      message(await addType({ name: '  primera VISITA ' }, 409)),
    ).toContain('Ya hay un tipo de cita con ese nombre');
    expect(
      message(
        await addType(
          { name: 'Recepción', practitionerIds: [receptionId] },
          400,
        ),
      ),
    ).toContain('profesionales activos que pasen consulta');
    await addType({ name: '   ' }, 400);
    await addType({ name: 'Larga', durationMinutes: 481 }, 400);

    const updated = types(
      await call('patch', `/settings/appointment-types/${first.id}`)
        .send({ durationMinutes: 45, practitionerIds: [doctorId] })
        .expect(200),
    );
    expect(named(updated, 'Primera visita')).toMatchObject({
      durationMinutes: 45,
      practitionerIds: [doctorId],
    });

    const temporary = named(
      types(await addType({ name: 'Temporal' })),
      'Temporal',
    )!;
    const afterArchive = types(
      await call(
        'delete',
        `/settings/appointment-types/${temporary.id}`,
      ).expect(200),
    );
    expect(named(afterArchive, 'Temporal')).toBeUndefined();
    await call('patch', `/settings/appointment-types/${temporary.id}`)
      .send({ durationMinutes: 20 })
      .expect(404);
    // Quitado del catálogo, su nombre vuelve a estar libre.
    await addType({ name: 'Temporal' });
  });

  it('lo lee quien da citas; solo administración lo cambia', async () => {
    const list = types(
      await call('get', '/settings/appointment-types', reception).expect(200),
    );
    expect(named(list, 'Primera visita')).toBeDefined();
    // La doctora atiende «Primera visita»; uno solo para otro no le sale.
    await addType({ name: 'Solo doctor', practitionerIds: [otherDoctorId] });
    const mine = types(
      await call('get', '/settings/appointment-types', doctor).expect(200),
    );
    expect(named(mine, 'Primera visita')).toBeDefined();
    expect(named(mine, 'Temporal')).toBeDefined();
    expect(named(mine, 'Solo doctor')).toBeUndefined();
    expect(
      named(
        types(await call('get', '/settings/appointment-types').expect(200)),
        'Solo doctor',
      ),
    ).toBeDefined();
    for (const token of [reception, doctor]) {
      await call('post', '/settings/appointment-types', token)
        .send({
          name: 'No',
          durationMinutes: 30,
          practitionerIds: [],
          whatsapp: false,
        })
        .expect(403);
      await call(
        'delete',
        `/settings/appointment-types/${named(list, 'Primera visita')!.id}`,
        token,
      ).expect(403);
    }
  });

  it('cada clínica ve y cambia solo los suyos', async () => {
    const mine = named(
      types(await call('get', '/settings/appointment-types').expect(200)),
      'Primera visita',
    )!;
    expect(
      types(
        await call('get', '/settings/appointment-types', adminB).expect(200),
      ),
    ).toEqual([]);
    await call('patch', `/settings/appointment-types/${mine.id}`, adminB)
      .send({ name: 'Robado' })
      .expect(404);
    await call(
      'delete',
      `/settings/appointment-types/${mine.id}`,
      adminB,
    ).expect(404);
  });

  it('WhatsApp ofrece como mucho 8', async () => {
    const before = types(
      await call('get', '/settings/appointment-types').expect(200),
    ).filter((t) => t.whatsapp).length;
    for (let i = before; i < 8; i++) {
      await addType({ name: `WhatsApp ${i}`, whatsapp: true });
    }
    expect(
      message(await addType({ name: 'WhatsApp 9', whatsapp: true }, 400)),
    ).toContain('como mucho 8');
    // Sin WhatsApp no hay límite.
    await addType({ name: 'Solo Agenda' });
  });

  it('la cita guarda su tipo, con la duración que se le dé', async () => {
    const list = types(
      await call('get', '/settings/appointment-types').expect(200),
    );
    const first = named(list, 'Primera visita')!; // solo la doctora
    const anyone = named(list, 'Solo Agenda')!;
    const book = (
      practitionerId: string,
      appointmentTypeId: string,
      time: string,
    ) =>
      call('post', `/patients/${tenantA.patientId}/appointments`).send({
        scheduledAt: `2031-03-04T${time}:00.000Z`,
        durationMinutes: 25,
        practitionerId,
        appointmentTypeId,
      });

    const booked = (await book(doctorId, first.id, '09:00').expect(201))
      .body as {
      id: string;
      appointmentTypeId: string;
      durationMinutes: number;
    };
    expect(booked.appointmentTypeId).toBe(first.id);
    expect(booked.durationMinutes).toBe(25);
    const detail = await call('get', `/appointments/${booked.id}`).expect(200);
    expect(detail.body).toMatchObject({
      appointmentTypeId: first.id,
      appointmentTypeName: 'Primera visita',
    });

    expect(
      message(await book(otherDoctorId, first.id, '10:00').expect(400)),
    ).toBe('Este profesional no atiende «Primera visita»');
    await book(otherDoctorId, anyone.id, '10:00').expect(201);

    // Pasarla a quien no lo atiende no se puede; quitarle el tipo, sí.
    await call('patch', `/appointments/${booked.id}`)
      .send({ practitionerId: otherDoctorId })
      .expect(400);
    await call('patch', `/appointments/${booked.id}`)
      .send({ appointmentTypeId: null })
      .expect(200);
    await call('patch', `/appointments/${booked.id}`)
      .send({ appointmentTypeId: first.id })
      .expect(200);

    // Quitado del catálogo: no sirve para una cita nueva, pero la que ya lo
    // tiene lo conserva al moverla.
    await call('delete', `/settings/appointment-types/${first.id}`).expect(200);
    expect(message(await book(doctorId, first.id, '11:00').expect(400))).toBe(
      'Ese tipo de cita ya no está en el catálogo',
    );
    await call('patch', `/appointments/${booked.id}`)
      .send({ scheduledAt: '2031-03-04T12:00:00.000Z' })
      .expect(200);
    expect(
      (await call('get', `/appointments/${booked.id}`).expect(200)).body,
    ).toMatchObject({ appointmentTypeName: 'Primera visita' });

    // El tipo de otra clínica no existe para esta.
    const foreign = named(
      types(
        await call('post', '/settings/appointment-types', adminB)
          .send({
            name: 'Ajeno',
            durationMinutes: 30,
            practitionerIds: [],
            whatsapp: false,
          })
          .expect(201),
      ),
      'Ajeno',
    )!;
    await book(doctorId, foreign.id, '13:00').expect(400);
  });
});
