// Consulta o cambia el estado de mantenimiento desde la consola del servidor,
// sin la API ni la base de datos (por ejemplo, si la API no arranca):
//
//   node dist/maintenance/maintenance-cli.js
//   node dist/maintenance/maintenance-cli.js maintenance --revision=3 \
//     --title="Mantenimiento programado" --message="Volvemos en 30 minutos." \
//     --reason="Actualización del servidor"
//   node dist/maintenance/maintenance-cli.js normal --revision=4 --reason="Todo comprobado"
//
// Lee MAINTENANCE_STATE_PATH igual que la API; ejecútalo desde la carpeta de
// la API para que la ruta relativa por defecto apunte al mismo fichero. La
// reapertura es siempre manual.
import { resolve } from 'node:path';
import {
  DEFAULT_MAINTENANCE_STATE_PATH,
  MAINTENANCE_MODES,
  MaintenanceMode,
  MaintenanceRevisionConflict,
  readMaintenanceState,
  writeMaintenanceState,
} from './maintenance-state';

export function runMaintenanceCli(
  argv: string[],
  env: NodeJS.ProcessEnv,
  out: (line: string) => void,
): number {
  const statePath = resolve(
    env.MAINTENANCE_STATE_PATH || DEFAULT_MAINTENANCE_STATE_PATH,
  );
  const options = new Map<string, string>();
  const positional: string[] = [];
  for (const arg of argv) {
    const match = /^--([a-z]+)=(.*)$/s.exec(arg);
    if (match) options.set(match[1], match[2]);
    else positional.push(arg);
  }
  const mode = positional[0];
  if (mode === undefined) {
    out(JSON.stringify(readMaintenanceState(statePath), null, 2));
    return 0;
  }
  const reason = (options.get('reason') ?? '').trim();
  const title = (options.get('title') ?? '').trim();
  const message = (options.get('message') ?? '').trim();
  const revision = Number(options.get('revision'));
  if (
    !MAINTENANCE_MODES.includes(mode as MaintenanceMode) ||
    reason.length < 8 ||
    (mode !== 'normal' && (!title || !message)) ||
    !options.has('revision') ||
    !Number.isInteger(revision) ||
    revision < -1
  ) {
    out(
      'Indica un modo válido (normal, notice, read_only o maintenance), --revision con la revisión consultada y --reason (8 caracteres o más). Los avisos y restricciones requieren también --title y --message.',
    );
    return 1;
  }
  try {
    writeMaintenanceState(
      statePath,
      { mode: mode as MaintenanceMode, revision, title, message, reason },
      { id: null, name: 'Consola del servidor' },
    );
  } catch (error) {
    if (error instanceof MaintenanceRevisionConflict) {
      out(`${error.message} Consulta el estado sin argumentos.`);
      return 1;
    }
    throw error;
  }
  out('Estado de mantenimiento actualizado. La reapertura es siempre manual.');
  return 0;
}

if (require.main === module) {
  process.exitCode = runMaintenanceCli(
    process.argv.slice(2),
    process.env,
    (line) => console.log(line),
  );
}
