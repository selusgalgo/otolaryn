import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  blockingNotice,
  MaintenanceRevisionConflict,
  noticeFor,
  readMaintenanceHistory,
  readMaintenanceState,
  writeMaintenanceState,
} from './maintenance-state';

const CLINIC_A = '11111111-1111-4111-8111-111111111111';
const CLINIC_B = '22222222-2222-4222-8222-222222222222';
const actor = { id: 'u1', name: 'Ana Admin' };

describe('maintenance state file', () => {
  let dir: string;
  let path: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'mederi-maintenance-'));
    path = join(dir, 'nested', 'state.json');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is normal when the file does not exist', () => {
    expect(readMaintenanceState(path)).toMatchObject({
      mode: 'normal',
      revision: 0,
    });
  });

  it('fails closed to maintenance when the file is unreadable', () => {
    writeMaintenanceState(
      path,
      { revision: 0, mode: 'normal', reason: 'Primer estado' },
      actor,
    );
    writeFileSync(path, '{"mode": "notice"');
    const state = readMaintenanceState(path);
    expect(state).toMatchObject({
      mode: 'maintenance',
      revision: -1,
      tenantIds: [],
    });
    // Se puede reabrir desde la revisión -1.
    expect(
      writeMaintenanceState(
        path,
        { revision: -1, mode: 'normal', reason: 'Fichero reparado' },
        actor,
      ),
    ).toMatchObject({ mode: 'normal', revision: 1 });
  });

  it('writes the state with 0600, bumps the revision and records history', () => {
    const first = writeMaintenanceState(
      path,
      {
        revision: 0,
        mode: 'maintenance',
        title: ' Mantenimiento ',
        message: 'Volvemos pronto',
        reason: 'Actualización de servidor',
        tenantIds: [CLINIC_A, CLINIC_A],
      },
      actor,
    );
    expect(first).toMatchObject({
      revision: 1,
      title: 'Mantenimiento',
      tenantIds: [CLINIC_A],
      updatedBy: actor,
    });
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(first);

    const second = writeMaintenanceState(
      path,
      {
        revision: 1,
        mode: 'normal',
        title: 'x',
        message: 'y',
        reason: 'Todo comprobado',
        tenantIds: [CLINIC_B],
      },
      actor,
    );
    // Volver a normal limpia aviso y alcance.
    expect(second).toMatchObject({
      revision: 2,
      mode: 'normal',
      title: '',
      message: '',
      tenantIds: [],
    });
    const history = readMaintenanceHistory(path);
    expect(history.map((entry) => entry.after.revision)).toEqual([2, 1]);
    expect(history[0].before.mode).toBe('maintenance');
  });

  it('rejects a stale revision without writing anything', () => {
    writeMaintenanceState(
      path,
      {
        revision: 0,
        mode: 'notice',
        title: 't',
        message: 'm',
        reason: 'Primer aviso',
      },
      actor,
    );
    expect(() =>
      writeMaintenanceState(
        path,
        { revision: 0, mode: 'normal', reason: 'Otro cambio' },
        actor,
      ),
    ).toThrow(MaintenanceRevisionConflict);
    expect(readMaintenanceState(path).mode).toBe('notice');
    expect(readMaintenanceHistory(path)).toHaveLength(1);
  });
});

describe('maintenance rules', () => {
  const base = {
    revision: 3,
    title: 'Mantenimiento',
    message: 'Volvemos en 30 minutos',
    reason: 'interno',
    nextUpdateAt: null,
    updatedAt: '2026-12-02T22:00:00.000Z',
    updatedBy: actor,
  };
  const req = (over: Partial<Parameters<typeof blockingNotice>[1]> = {}) => ({
    method: 'POST',
    path: '/patients',
    role: 'doctor',
    tenantId: CLINIC_A,
    ...over,
  });

  it('never exposes the internal reason or the clinic list', () => {
    const notice = noticeFor(
      { ...base, mode: 'notice', tenantIds: [CLINIC_A, CLINIC_B] },
      CLINIC_A,
    );
    expect(notice).not.toHaveProperty('reason');
    expect(notice).not.toHaveProperty('tenantIds');
    expect(notice).not.toHaveProperty('updatedBy');
  });

  it('only shows a scoped notice to the clinics in scope', () => {
    const state = { ...base, mode: 'notice' as const, tenantIds: [CLINIC_A] };
    expect(noticeFor(state, CLINIC_A)).not.toBeNull();
    expect(noticeFor(state, CLINIC_B)).toBeNull();
    expect(noticeFor(state, null)).toBeNull();
  });

  it('notice blocks nothing', () => {
    expect(
      blockingNotice({ ...base, mode: 'notice', tenantIds: [] }, req()),
    ).toBeNull();
  });

  it('read_only blocks writes but lets reads through', () => {
    const state = { ...base, mode: 'read_only' as const, tenantIds: [] };
    expect(blockingNotice(state, req())).toMatchObject({ mode: 'read_only' });
    expect(blockingNotice(state, req({ method: 'PATCH' }))).not.toBeNull();
    expect(blockingNotice(state, req({ method: 'GET' }))).toBeNull();
    expect(blockingNotice(state, req({ method: 'head' }))).toBeNull();
  });

  it('maintenance blocks reads too, including anonymous public routes', () => {
    const state = { ...base, mode: 'maintenance' as const, tenantIds: [] };
    expect(blockingNotice(state, req({ method: 'GET' }))).not.toBeNull();
    expect(
      blockingNotice(
        state,
        req({ path: '/public/sepa/abc', role: null, tenantId: null }),
      ),
    ).not.toBeNull();
  });

  it('keeps login, platform, status and health open, and lets superadmin through', () => {
    const state = { ...base, mode: 'maintenance' as const, tenantIds: [] };
    for (const path of [
      '/auth/login',
      '/auth/refresh',
      '/platform/tenants',
      '/platform/maintenance',
      '/maintenance/status',
      '/',
    ]) {
      expect(blockingNotice(state, req({ path }))).toBeNull();
    }
    expect(
      blockingNotice(state, req({ role: 'superadmin', tenantId: null })),
    ).toBeNull();
    // Un prefijo parecido no cuenta como exento.
    expect(blockingNotice(state, req({ path: '/platformx' }))).not.toBeNull();
    expect(blockingNotice(state, req({ path: '/authority' }))).not.toBeNull();
  });

  it('scoped maintenance only blocks the clinics in scope', () => {
    const state = {
      ...base,
      mode: 'maintenance' as const,
      tenantIds: [CLINIC_A],
    };
    expect(blockingNotice(state, req())).not.toBeNull();
    expect(blockingNotice(state, req({ tenantId: CLINIC_B }))).toBeNull();
    expect(blockingNotice(state, req({ tenantId: null }))).toBeNull();
  });
});
