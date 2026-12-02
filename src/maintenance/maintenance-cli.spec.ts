import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMaintenanceCli } from './maintenance-cli';
import {
  readMaintenanceHistory,
  readMaintenanceState,
} from './maintenance-state';

describe('maintenance CLI', () => {
  let dir: string;
  let env: NodeJS.ProcessEnv;
  let lines: string[];
  const out = (line: string) => lines.push(line);
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'mederi-maintenance-cli-'));
    env = { MAINTENANCE_STATE_PATH: join(dir, 'state.json') };
    lines = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('prints the state without arguments', () => {
    expect(runMaintenanceCli([], env, out)).toBe(0);
    expect(JSON.parse(lines[0])).toMatchObject({ mode: 'normal', revision: 0 });
  });

  it('changes the state as "Consola del servidor"', () => {
    const code = runMaintenanceCli(
      [
        'maintenance',
        '--revision=0',
        '--title=Mantenimiento',
        '--message=Volvemos pronto',
        '--reason=Base de datos caída',
      ],
      env,
      out,
    );
    expect(code).toBe(0);
    expect(readMaintenanceState(env.MAINTENANCE_STATE_PATH!)).toMatchObject({
      mode: 'maintenance',
      revision: 1,
      updatedBy: { id: null, name: 'Consola del servidor' },
    });
    expect(readMaintenanceHistory(env.MAINTENANCE_STATE_PATH!)).toHaveLength(1);
  });

  it('refuses incomplete or stale changes', () => {
    expect(
      runMaintenanceCli(
        ['maintenance', '--revision=0', '--reason=Sin título'],
        env,
        out,
      ),
    ).toBe(1);
    expect(
      runMaintenanceCli(['normal', '--reason=Sin revisión'], env, out),
    ).toBe(1);
    expect(
      runMaintenanceCli(['normal', '--revision=0', '--reason=corto'], env, out),
    ).toBe(1);
    expect(
      runMaintenanceCli(
        ['normal', '--revision=5', '--reason=Revisión antigua'],
        env,
        out,
      ),
    ).toBe(1);
    expect(readMaintenanceState(env.MAINTENANCE_STATE_PATH!).revision).toBe(0);
  });
});
