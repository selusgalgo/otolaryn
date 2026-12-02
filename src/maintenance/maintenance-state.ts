import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  writeSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

// Estado de mantenimiento de la plataforma, guardado en un fichero JSON y no
// en la base de datos: tiene que poder leerse y cambiarse aunque PostgreSQL
// esté caído o en plena restauración, que es justo cuando más se necesita.
// Este módulo no depende de Nest para que la consola del servidor
// (maintenance-cli.ts) use exactamente las mismas reglas que la API.

export const MAINTENANCE_MODES = [
  'normal',
  'notice',
  'read_only',
  'maintenance',
] as const;
export type MaintenanceMode = (typeof MAINTENANCE_MODES)[number];

export const MAINTENANCE_MODE_LABELS: Record<MaintenanceMode, string> = {
  normal: 'Funcionamiento normal',
  notice: 'Aviso sin restricciones',
  read_only: 'Solo consulta',
  maintenance: 'Mantenimiento',
};

export interface MaintenanceActor {
  id: string | null;
  name: string;
}

export interface MaintenanceState {
  revision: number;
  mode: MaintenanceMode;
  title: string;
  message: string;
  // Motivo interno: solo lo ve la superadministración.
  reason: string;
  // Clínicas afectadas. Vacío = todas.
  tenantIds: string[];
  nextUpdateAt: string | null;
  updatedAt: string | null;
  updatedBy: MaintenanceActor | null;
}

// Lo que ve una clínica: sin motivo interno, sin responsable y sin la lista
// de otras clínicas afectadas.
export type MaintenanceNotice = Pick<
  MaintenanceState,
  'revision' | 'title' | 'message' | 'nextUpdateAt' | 'updatedAt'
> & { mode: Exclude<MaintenanceMode, 'normal'> };

export interface MaintenanceHistoryEntry {
  before: MaintenanceState;
  after: MaintenanceState;
}

export interface MaintenanceUpdate {
  revision: number;
  mode: MaintenanceMode;
  title?: string;
  message?: string;
  reason: string;
  tenantIds?: string[];
  nextUpdateAt?: string | null;
}

export class MaintenanceRevisionConflict extends Error {
  constructor() {
    super(
      'El estado de mantenimiento ha cambiado mientras lo editabas. Actualiza la página antes de guardar.',
    );
  }
}

export const HISTORY_LIMIT = 25;

// Relativa a la carpeta desde la que arranca la API (como ATTACHMENTS_DIR).
// /storage está en .gitignore, así que un despliegue con git no la toca.
export const DEFAULT_MAINTENANCE_STATE_PATH =
  './storage/maintenance/state.json';

export function normalState(): MaintenanceState {
  return {
    revision: 0,
    mode: 'normal',
    title: '',
    message: '',
    reason: '',
    tenantIds: [],
    nextUpdateAt: null,
    updatedAt: null,
    updatedBy: null,
  };
}

// Si el fichero existe pero no se puede interpretar, se cierra el servicio
// en lugar de abrirlo: no sabemos qué restricción había y, con datos de
// pacientes, es preferible un mantenimiento de más a una escritura de más.
// La superadministración sigue entrando para corregirlo.
function unreadableState(): MaintenanceState {
  return {
    ...normalState(),
    revision: -1,
    mode: 'maintenance',
    title: 'Servicio temporalmente no disponible',
    message: 'Estamos revisando una incidencia. Vuelve a intentarlo más tarde.',
    reason:
      'El fichero de estado de mantenimiento no se puede leer. Revisa el almacenamiento del servidor antes de reabrir.',
  };
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isValidState(value: unknown): value is MaintenanceState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Record<string, unknown>;
  return (
    MAINTENANCE_MODES.includes(state.mode as MaintenanceMode) &&
    Number.isInteger(state.revision) &&
    typeof state.title === 'string' &&
    typeof state.message === 'string' &&
    typeof state.reason === 'string' &&
    isStringArray(state.tenantIds) &&
    (state.nextUpdateAt === null || typeof state.nextUpdateAt === 'string')
  );
}

export function historyPath(statePath: string): string {
  return join(dirname(statePath), 'history.jsonl');
}

export function readMaintenanceState(statePath: string): MaintenanceState {
  let raw: string;
  try {
    raw = readFileSync(statePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return normalState();
    }
    return unreadableState();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidState(parsed) ? parsed : unreadableState();
  } catch {
    return unreadableState();
  }
}

export function readMaintenanceHistory(
  statePath: string,
): MaintenanceHistoryEntry[] {
  const path = historyPath(statePath);
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean);
  const entries: MaintenanceHistoryEntry[] = [];
  for (const line of lines.slice(-HISTORY_LIMIT).reverse()) {
    try {
      const entry = JSON.parse(line) as MaintenanceHistoryEntry;
      if (isValidState(entry?.after)) entries.push(entry);
    } catch {
      // Una línea dañada no debe ocultar el resto del historial.
    }
  }
  return entries;
}

// Escritura atómica: fichero temporal + fsync + rename, para que un corte a
// mitad nunca deje un JSON a medias (que cerraría el servicio).
function writeAtomically(path: string, content: string): void {
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  const fd = openSync(temporary, 'w', 0o600);
  try {
    writeSync(fd, content);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, path);
  chmodSync(path, 0o600);
}

// La API corre en un único proceso y Node es monohilo: entre leer la
// revisión y escribir no hay ningún await, así que dos peticiones no pueden
// intercalarse. La consola del servidor sí es otro proceso; la revisión
// obligatoria hace que, en el peor caso, uno de los dos vea el conflicto al
// siguiente intento en lugar de pisar un cambio sin saberlo.
export function writeMaintenanceState(
  statePath: string,
  update: MaintenanceUpdate,
  actor: MaintenanceActor,
  now: Date = new Date(),
): MaintenanceState {
  mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
  const before = readMaintenanceState(statePath);
  if (update.revision !== before.revision) {
    throw new MaintenanceRevisionConflict();
  }
  const normal = update.mode === 'normal';
  const after: MaintenanceState = {
    revision: Math.max(0, before.revision) + 1,
    mode: update.mode,
    title: normal ? '' : (update.title ?? '').trim(),
    message: normal ? '' : (update.message ?? '').trim(),
    reason: update.reason.trim(),
    tenantIds: normal ? [] : [...new Set(update.tenantIds ?? [])],
    nextUpdateAt: normal ? null : (update.nextUpdateAt ?? null),
    updatedAt: now.toISOString(),
    updatedBy: actor,
  };
  // Primero el historial: si no se puede registrar quién cambió qué, no se
  // cambia.
  appendFileSync(
    historyPath(statePath),
    `${JSON.stringify({ before, after })}\n`,
    { mode: 0o600 },
  );
  writeAtomically(statePath, JSON.stringify(after, null, 2));
  return after;
}

export function noticeFor(
  state: MaintenanceState,
  tenantId: string | null,
): MaintenanceNotice | null {
  if (state.mode === 'normal') return null;
  if (
    state.tenantIds.length > 0 &&
    (tenantId === null || !state.tenantIds.includes(tenantId))
  ) {
    return null;
  }
  return {
    revision: state.revision,
    mode: state.mode,
    title: state.title,
    message: state.message,
    nextUpdateAt: state.nextUpdateAt,
    updatedAt: state.updatedAt,
  };
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Rutas que nunca se bloquean: entrar y salir (para poder llegar al aviso y
// para que la superadministración pueda entrar a reabrir), la propia
// superadministración, la consulta del aviso y la comprobación de salud.
export function isExemptPath(path: string): boolean {
  return (
    path === '/' ||
    path === '/maintenance/status' ||
    path === '/auth' ||
    path.startsWith('/auth/') ||
    path === '/platform' ||
    path.startsWith('/platform/')
  );
}

export interface MaintenanceRequest {
  method: string;
  path: string;
  role: string | null;
  tenantId: string | null;
}

// Devuelve el aviso que bloquea la petición, o null si puede seguir.
export function blockingNotice(
  state: MaintenanceState,
  request: MaintenanceRequest,
): MaintenanceNotice | null {
  if (request.role === 'superadmin' || isExemptPath(request.path)) {
    return null;
  }
  const notice = noticeFor(state, request.tenantId);
  if (!notice || notice.mode === 'notice') return null;
  if (
    notice.mode === 'read_only' &&
    READ_METHODS.has(request.method.toUpperCase())
  ) {
    return null;
  }
  return notice;
}
