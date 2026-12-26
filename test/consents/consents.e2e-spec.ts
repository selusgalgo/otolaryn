import { createHash } from 'node:crypto';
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
import { appPool, ownerPool } from '../rls/support/pools';

const PASSWORD = 'Consentimientos-1!';
// PNG de 1×1 (el trazo real es más grande; aquí solo importa que sea PNG).
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

interface Template {
  id: string;
  kind: string;
  title: string;
  body: string;
  version: number;
}
interface Summary {
  id: string;
  kind: string;
  accepted: boolean;
  signerName: string;
  collectedByName: string;
  revokedAt: string | null;
  canRead: boolean;
  canRevoke: boolean;
}
interface View {
  consents: Summary[];
  templates: Template[];
  privacyNotice: 'none' | 'pending' | 'signed';
}

function sub(token: string): string {
  return (
    JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
    ) as { sub: string }
  ).sub;
}

describe('Consentimientos', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Pool;
  let appRole: Pool;
  let tenantA: TestTenant;
  let tenantB: TestTenant;
  // Administrador que pasa consulta (el de la clínica de prueba).
  let admin: string;
  // Administradora que no pasa consulta.
  let manager: string;
  let doctor: string;
  let reception: string;
  let adminB: string;
  let notice: Template;
  let procedure: Template;
  let marketing: Template;

  const req = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    token: string,
  ) => request(server)[method](path).set('Authorization', `Bearer ${token}`);
  const view = async (token: string, patientId = tenantA.patientId) =>
    (await req('get', `/patients/${patientId}/consents`, token).expect(200))
      .body as View;
  const sign = (token: string, body: Record<string, unknown>) =>
    req('post', `/patients/${tenantA.patientId}/consents`, token).send(body);
  const typed = (template: Template, over: Record<string, unknown> = {}) => ({
    templateId: template.id,
    templateVersion: template.version,
    accepted: true,
    signerType: 'paciente',
    signerName: tenantA.patientName,
    signatureMethod: 'nombre',
    typedName: tenantA.patientName.toUpperCase(),
    confirmed: true,
    ...over,
  });
  const drawn = (template: Template, over: Record<string, unknown> = {}) => ({
    ...typed(template),
    signatureMethod: 'trazo',
    typedName: undefined,
    signaturePng: PNG,
    ...over,
  });

  beforeAll(async () => {
    owner = ownerPool();
    appRole = appPool(2);
    [tenantA, tenantB] = await createTestTenants(owner);
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const run = Date.now();
    const addUser = async (name: string, role: string) => {
      const email = `${name}-${run}@rls-test.local`;
      await owner.query(
        `INSERT INTO iam.users (tenant_id, email, password_hash, role, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, 'Firmas')`,
        [tenantA.id, email, hash, role, name],
      );
      return email;
    };
    const emails = {
      manager: await addUser('gestora', 'admin'),
      doctor: await addUser('doctora', 'profesional'),
      reception: await addUser('recepcion', 'recepcion'),
    };
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    const login = async (identifier: string, password = PASSWORD) =>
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
    manager = await login(emails.manager);
    doctor = await login(emails.doctor);
    reception = await login(emails.reception);
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await appRole?.end();
    if (tenantA) await destroyTestTenants(owner, [tenantA, tenantB]);
    await owner?.end();
  });

  it('los textos los escribe y cambia solo el administrador', async () => {
    const draft = {
      kind: 'informativa',
      title: 'Protección de datos',
      body: 'Texto de la clínica.',
    };
    await req('get', '/consent-templates', doctor).expect(403);
    await req('get', '/consent-templates', reception).expect(403);
    await req('post', '/consent-templates', doctor).send(draft).expect(403);
    await req('post', '/consent-templates', reception).send(draft).expect(403);

    const setup = async () =>
      (
        (await req('get', '/settings/setup-status', admin).expect(200))
          .body as {
          milestones: {
            key: string;
            items: { key: string; done: boolean }[];
          }[];
        }
      ).milestones
        .find((m) => m.key === 'consultation')!
        .items.find((i) => i.key === 'privacy-notice')!;
    expect((await setup()).done).toBe(false);

    notice = (
      await req('post', '/consent-templates', manager).send(draft).expect(201)
    ).body as Template;
    expect(notice.version).toBe(1);
    expect((await setup()).done).toBe(true);

    // Cambiar el texto sube la versión; guardarlo igual, no.
    notice = (
      await req('patch', `/consent-templates/${notice.id}`, admin)
        .send({ body: 'Texto de la clínica, versión revisada.' })
        .expect(200)
    ).body as Template;
    expect(notice.version).toBe(2);
    const same = (
      await req('patch', `/consent-templates/${notice.id}`, admin)
        .send({ body: notice.body })
        .expect(200)
    ).body as Template;
    expect(same.version).toBe(2);

    procedure = (
      await req('post', '/consent-templates', admin)
        .send({
          kind: 'procedimiento',
          title: 'Amigdalectomía',
          body: 'Riesgos y alternativas.',
        })
        .expect(201)
    ).body as Template;
    marketing = (
      await req('post', '/consent-templates', admin)
        .send({
          kind: 'comunicaciones',
          title: 'Comunicaciones',
          body: '¿Autoriza?',
        })
        .expect(201)
    ).body as Template;
    const gone = (
      await req('post', '/consent-templates', admin)
        .send({ kind: 'imagen', title: 'Fotos', body: 'Uso de imágenes.' })
        .expect(201)
    ).body as Template;
    await req('delete', `/consent-templates/${gone.id}`, admin).expect(204);
    const list = (await req('get', '/consent-templates', admin).expect(200))
      .body as Template[];
    expect(list.map((t) => t.kind)).toEqual([
      'informativa',
      'comunicaciones',
      'procedimiento',
    ]);
  });

  it('a cada uno le ofrece lo que puede recoger', async () => {
    const forReception = await view(reception);
    expect(forReception.privacyNotice).toBe('pending');
    expect(forReception.templates.map((t) => t.kind)).toEqual([
      'informativa',
      'comunicaciones',
    ]);
    expect(forReception.templates[0].body).toBe(notice.body);
    expect((await view(manager)).templates.map((t) => t.kind)).not.toContain(
      'procedimiento',
    );
    expect((await view(doctor)).templates.map((t) => t.kind)).toContain(
      'procedimiento',
    );
  });

  it('recepción recoge la cláusula informativa con el nombre escrito', async () => {
    const res = await sign(reception, typed(notice)).expect(201);
    const signed = res.body as Summary;
    expect(signed).toMatchObject({
      templateId: notice.id,
      kind: 'informativa',
      signerName: tenantA.patientName,
      collectedByName: 'recepcion Firmas',
      revokedAt: null,
    });
    expect((await view(reception)).privacyNotice).toBe('signed');

    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      const {
        rows: [row],
      } = await client.query<{
        title: string;
        body: string;
        template_version: number;
        document_sha256: string;
        collected_by_user_id: string;
      }>(
        `SELECT title, body, template_version, document_sha256, collected_by_user_id
           FROM public.patient_consents WHERE id = $1`,
        [signed.id],
      );
      await client.query('COMMIT');
      expect(row).toMatchObject({
        title: notice.title,
        body: notice.body,
        template_version: 2,
        collected_by_user_id: sub(reception),
      });
      expect(row.document_sha256).toBe(
        createHash('sha256')
          .update(`${notice.title}\n\n${notice.body}`)
          .digest('hex'),
      );
    } finally {
      client.release();
    }
  });

  it('el consentimiento de un procedimiento solo lo recoge quien pasa consulta', async () => {
    await sign(reception, drawn(procedure)).expect(403);
    await sign(manager, drawn(procedure)).expect(403);
    await sign(doctor, drawn(procedure)).expect(201);
    await sign(admin, drawn(procedure)).expect(201);
  });

  it('no guarda una firma que no vale', async () => {
    await sign(
      doctor,
      drawn(procedure, { templateVersion: 1, templateId: notice.id }),
    ).expect(409);
    await sign(reception, typed(notice, { typedName: 'Otra Persona' })).expect(
      400,
    );
    await sign(
      reception,
      drawn(notice, { signaturePng: 'data:image/png;base64,R0lGODlh' }),
    ).expect(400);
    await sign(reception, typed(notice, { confirmed: false })).expect(400);
    await sign(reception, typed(notice, { accepted: false })).expect(400);
    await sign(
      reception,
      typed(notice, {
        signerType: 'representante',
        signerName: 'Ana Tutora',
        typedName: 'Ana Tutora',
      }),
    ).expect(400);
    await sign(
      reception,
      typed(notice, {
        signerType: 'representante',
        signerName: 'Ana Tutora',
        typedName: 'ana tutora',
        representativeRelation: 'Madre',
      }),
    ).expect(201);
    // Una autorización sí admite «No acepta».
    const refused = (
      await sign(reception, typed(marketing, { accepted: false })).expect(201)
    ).body as Summary;
    expect(refused.accepted).toBe(false);
    // Una negativa no se revoca: si cambia de opinión, se firma de nuevo.
    expect(refused.canRevoke).toBe(false);
    await req(
      'post',
      `/patient-consents/${refused.id}/revoke`,
      reception,
    ).expect(409);
  });

  it('recepción ve que hay un consentimiento de procedimiento, pero no lo abre ni lo revoca', async () => {
    const forReception = await view(reception);
    const proc = forReception.consents.find((c) => c.kind === 'procedimiento')!;
    expect(proc).toMatchObject({ canRead: false, canRevoke: false });
    await req('get', `/patient-consents/${proc.id}/pdf`, reception).expect(403);
    await req('post', `/patient-consents/${proc.id}/revoke`, reception).expect(
      403,
    );

    const own = forReception.consents.find((c) => c.kind === 'informativa')!;
    const pdf = await req(
      'get',
      `/patient-consents/${own.id}/pdf`,
      reception,
    ).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.headers['content-disposition']).toMatch(
      /filename="consentimiento-[^"]+-proteccion-de-datos\.pdf"/,
    );
    const drawnPdf = await req(
      'get',
      `/patient-consents/${proc.id}/pdf`,
      manager,
    ).expect(200);
    expect(drawnPdf.headers['content-type']).toContain('application/pdf');

    const log = (
      await req(
        'get',
        `/access-log?patientId=${tenantA.patientId}`,
        admin,
      ).expect(200)
    ).body as {
      data: { userId: string; action: string; detail: string | null }[];
    };
    expect(log.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: sub(reception),
          action: 'pdf',
          detail: 'consentimiento',
        }),
        expect.objectContaining({
          userId: sub(manager),
          action: 'pdf',
          detail: 'consentimiento',
        }),
      ]),
    );
  });

  it('se revoca una vez, quien puede recogerlo', async () => {
    const before = await view(doctor);
    const proc = before.consents.find((c) => c.kind === 'procedimiento')!;
    const revoked = (
      await req('post', `/patient-consents/${proc.id}/revoke`, doctor).expect(
        201,
      )
    ).body as Summary;
    expect(revoked.revokedAt).not.toBeNull();
    expect(revoked.canRevoke).toBe(false);
    await req('post', `/patient-consents/${proc.id}/revoke`, doctor).expect(
      409,
    );

    // Revocadas todas las cláusulas, vuelve a estar pendiente.
    for (const c of (await view(reception)).consents) {
      if (c.kind === 'informativa' && !c.revokedAt) {
        await req('post', `/patient-consents/${c.id}/revoke`, reception).expect(
          201,
        );
      }
    }
    expect((await view(reception)).privacyNotice).toBe('pending');
  });

  it('otra clínica no ve ni toca nada', async () => {
    const own = (await view(admin)).consents[0];
    await req('get', `/patients/${tenantA.patientId}/consents`, adminB).expect(
      404,
    );
    await req('get', `/patient-consents/${own.id}/pdf`, adminB).expect(404);
    await req('post', `/patient-consents/${own.id}/revoke`, adminB).expect(404);
    await req('patch', `/consent-templates/${notice.id}`, adminB)
      .send({ title: 'Ajeno' })
      .expect(404);
    expect((await view(adminB, tenantB.patientId)).templates).toEqual([]);
  });

  it('la aplicación no puede cambiar una firma, solo revocarla', async () => {
    const client = await appRole.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantA.id,
      ]);
      await expect(
        client.query(`UPDATE public.patient_consents SET signer_name = 'Otro'`),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
