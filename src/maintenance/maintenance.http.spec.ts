import {
  Controller,
  Get,
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { Tenant } from '../iam/entities/tenant.entity';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { RolesGuard } from '../iam/roles.guard';
import {
  MaintenanceStatusController,
  PlatformMaintenanceController,
} from './maintenance.controller';
import { MaintenanceMiddleware } from './maintenance.middleware';
import { MaintenanceHealthService } from './maintenance-health.service';
import { MaintenanceService } from './maintenance.service';

const SECRET = 'test-secret-test-secret-test-secret';
const CLINIC_A = '11111111-1111-4111-8111-111111111111';
const CLINIC_B = '22222222-2222-4222-8222-222222222222';

@Controller()
class FakeBusinessController {
  @Get('patients') list() {
    return ['ok'];
  }
  @Post('patients') create() {
    return { created: true };
  }
  @Post('auth/login') login() {
    return { token: 'x' };
  }
}

describe('maintenance over HTTP', () => {
  let app: INestApplication;
  let dir: string;
  let jwt: JwtService;
  const tenantCount = jest.fn();

  const token = (role: string, tenantId: string | null) =>
    `Bearer ${jwt.sign({ sub: 'u1', role, tenant_id: tenantId, first_name: 'Ana', last_name: 'Admin' })}`;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'mederi-maintenance-http-'));
    process.env.MAINTENANCE_STATE_PATH = join(dir, 'state.json');

    @Module({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true }),
        JwtModule.register({
          secret: SECRET,
          signOptions: { algorithm: 'HS256' },
        }),
      ],
      controllers: [
        FakeBusinessController,
        MaintenanceStatusController,
        PlatformMaintenanceController,
      ],
      providers: [
        MaintenanceService,
        RolesGuard,
        {
          provide: MaintenanceHealthService,
          useValue: { checks: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: getRepositoryToken(Tenant),
          useValue: {
            find: jest
              .fn()
              .mockResolvedValue([{ id: CLINIC_A, name: 'Clínica A' }]),
            count: tenantCount,
          },
        },
      ],
    })
    class TestModule implements NestModule {
      configure(consumer: MiddlewareConsumer) {
        consumer.apply(MaintenanceMiddleware).forRoutes('*');
      }
    }

    const moduleRef = await Test.createTestingModule({ imports: [TestModule] })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: {
          switchToHttp: () => {
            getRequest: () => {
              headers: Record<string, string>;
              user?: unknown;
            };
          };
        }) => {
          const req = ctx.switchToHttp().getRequest();
          const claims = jwt.verify<{
            sub: string;
            role: string;
            tenant_id: string | null;
          }>(req.headers.authorization.slice(7));
          req.user = {
            userId: claims.sub,
            role: claims.role,
            tenantId: claims.tenant_id,
            firstName: 'Ana',
            lastName: 'Admin',
          };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
    delete process.env.MAINTENANCE_STATE_PATH;
  });

  async function setState(body: Record<string, unknown>) {
    const current = await request(app.getHttpServer())
      .get('/platform/maintenance')
      .set('Authorization', token('superadmin', null))
      .expect(200);
    return request(app.getHttpServer())
      .put('/platform/maintenance')
      .set('Authorization', token('superadmin', null))
      .send({
        revision: (current.body as { state: { revision: number } }).state
          .revision,
        ...body,
      });
  }

  it('only a superadmin can read or change the maintenance state', async () => {
    await request(app.getHttpServer())
      .get('/platform/maintenance')
      .set('Authorization', token('admin', CLINIC_A))
      .expect(403);
    await request(app.getHttpServer())
      .put('/platform/maintenance')
      .set('Authorization', token('admin', CLINIC_A))
      .send({ revision: 0, mode: 'normal', reason: 'Intento de clínica' })
      .expect(403);
  });

  it('validates title, message and reason', async () => {
    const res = await setState({ mode: 'maintenance', reason: 'corto' });
    expect(res.status).toBe(400);
  });

  it('rejects an outdated revision with 409', async () => {
    const res = await request(app.getHttpServer())
      .put('/platform/maintenance')
      .set('Authorization', token('superadmin', null))
      .send({ revision: 99, mode: 'normal', reason: 'Revisión antigua' });
    expect(res.status).toBe(409);
  });

  it('maintenance for all clinics returns 503 to clinic users but not to login or superadmin', async () => {
    await setState({
      mode: 'maintenance',
      title: 'Mantenimiento',
      message: 'Volvemos en 30 minutos',
      reason: 'Actualización',
    }).then((r) => expect(r.status).toBe(200));

    const blocked = await request(app.getHttpServer())
      .get('/patients')
      .set('Authorization', token('doctor', CLINIC_A))
      .expect(503);
    expect(blocked.headers['retry-after']).toBe('60');
    expect(blocked.body).toMatchObject({
      code: 'MAINTENANCE',
      message: 'Volvemos en 30 minutos',
      maintenance: { mode: 'maintenance' },
    });
    expect(
      (blocked.body as { maintenance: object }).maintenance,
    ).not.toHaveProperty('reason');

    await request(app.getHttpServer()).get('/patients').expect(503);
    // Un token con firma falsa no se libra.
    await request(app.getHttpServer())
      .get('/patients')
      .set(
        'Authorization',
        `Bearer ${new JwtService({ secret: 'otro' }).sign({ role: 'superadmin' })}`,
      )
      .expect(503);
    await request(app.getHttpServer()).post('/auth/login').expect(201);
    await request(app.getHttpServer())
      .get('/patients')
      .set('Authorization', token('superadmin', null))
      .expect(200);

    const status = await request(app.getHttpServer())
      .get('/maintenance/status')
      .set('Authorization', token('doctor', CLINIC_A))
      .expect(200);
    expect((status.body as { notice: unknown }).notice).toMatchObject({
      mode: 'maintenance',
      title: 'Mantenimiento',
    });
  });

  it('read-only for one clinic blocks only its writes', async () => {
    tenantCount.mockResolvedValueOnce(1);
    await setState({
      mode: 'read_only',
      title: 'Solo consulta',
      message: 'Revisando datos',
      reason: 'Revisión de datos',
      tenantIds: [CLINIC_A],
    }).then((r) => expect(r.status).toBe(200));

    await request(app.getHttpServer())
      .get('/patients')
      .set('Authorization', token('doctor', CLINIC_A))
      .expect(200);
    const blocked = await request(app.getHttpServer())
      .post('/patients')
      .set('Authorization', token('doctor', CLINIC_A))
      .expect(503);
    expect((blocked.body as { message: string }).message).toContain(
      'solo consulta',
    );
    await request(app.getHttpServer())
      .post('/patients')
      .set('Authorization', token('doctor', CLINIC_B))
      .expect(201);

    const other = await request(app.getHttpServer())
      .get('/maintenance/status')
      .set('Authorization', token('doctor', CLINIC_B))
      .expect(200);
    expect((other.body as { notice: unknown }).notice).toBeNull();
  });

  it('rejects clinics that do not exist', async () => {
    tenantCount.mockResolvedValueOnce(0);
    const res = await setState({
      mode: 'notice',
      title: 'Aviso',
      message: 'Mensaje',
      reason: 'Aviso a una clínica',
      tenantIds: [CLINIC_B],
    });
    expect(res.status).toBe(400);
  });

  it('back to normal reopens everything and keeps the history', async () => {
    await setState({ mode: 'normal', reason: 'Todo comprobado' }).then((r) =>
      expect(r.status).toBe(200),
    );
    await request(app.getHttpServer())
      .post('/patients')
      .set('Authorization', token('doctor', CLINIC_A))
      .expect(201);
    const res = await request(app.getHttpServer())
      .get('/platform/maintenance')
      .set('Authorization', token('superadmin', null))
      .expect(200);
    expect(
      (res.body as { history: { after: { mode: string } }[] }).history.map(
        (h) => h.after.mode,
      ),
    ).toEqual(['normal', 'read_only', 'maintenance']);
    expect((res.body as { clinics: unknown }).clinics).toEqual([
      { id: CLINIC_A, name: 'Clínica A' },
    ]);
  });
});
