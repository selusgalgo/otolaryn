import { ConfigService } from '@nestjs/config';
import { tmpdir } from 'node:os';
import type { DataSource } from 'typeorm';
import { MaintenanceHealthService } from './maintenance-health.service';
import type { MaintenanceService } from './maintenance.service';
import { normalState } from './maintenance-state';

const NOW = new Date('2026-12-03T09:00:00Z');

function service(query: jest.Mock, revision = 0) {
  const maintenance = {
    state: () => ({ ...normalState(), revision }),
    statePath: '/x/state.json',
  } as unknown as MaintenanceService;
  const config = new ConfigService({ ATTACHMENTS_DIR: tmpdir() });
  return new MaintenanceHealthService(
    { query } as unknown as DataSource,
    maintenance,
    config,
  );
}

const byKey = async (s: MaintenanceHealthService) =>
  Object.fromEntries((await s.checks(NOW)).map((c) => [c.key, c]));

describe('MaintenanceHealthService', () => {
  it('reports everything ok after a recent successful daily backup', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ '?column?': 1 }])
      .mockResolvedValueOnce([
        {
          status: 'succeeded',
          started_at: new Date('2026-12-03T01:30:00Z'),
          tenant_count: 2,
          success_count: 2,
        },
      ]);
    const checks = await byKey(service(query));
    expect(checks.database.status).toBe('ok');
    expect(checks.backup).toMatchObject({ status: 'ok' });
    expect(checks.backup.detail).toContain('2 clínicas');
    expect(checks.disk.status).not.toBe(undefined);
    expect(checks.maintenance.status).toBe('ok');
  });

  it('flags a daily backup older than 26 hours as an error', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          status: 'succeeded',
          started_at: new Date('2026-12-01T01:30:00Z'),
          tenant_count: 2,
          success_count: 2,
        },
      ]);
    expect((await byKey(service(query))).backup.status).toBe('error');
  });

  it('flags partial and missing backups as warnings', async () => {
    const partial = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          status: 'partial',
          started_at: new Date('2026-12-03T01:30:00Z'),
          tenant_count: 3,
          success_count: 2,
        },
      ]);
    expect((await byKey(service(partial))).backup.status).toBe('warning');
    const none = jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    expect((await byKey(service(none))).backup.status).toBe('warning');
  });

  it('keeps reporting when the database is down or the state file is unreadable', async () => {
    const query = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const checks = await byKey(service(query, -1));
    expect(checks.database.status).toBe('error');
    expect(checks.backup.status).toBe('warning');
    expect(checks.maintenance.status).toBe('error');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
