// Tipos y textos compartidos por servidor y cliente. La consulta a la API
// está en maintenance-server.ts para que no acabe en el código del navegador.
// Mismo modelo que la API (src/maintenance/maintenance-state.ts).
export const MAINTENANCE_MODES = [
  "normal",
  "notice",
  "read_only",
  "maintenance",
] as const;
export type MaintenanceMode = (typeof MAINTENANCE_MODES)[number];

export const MAINTENANCE_MODE_LABELS: Record<MaintenanceMode, string> = {
  normal: "Funcionamiento normal",
  notice: "Aviso sin restricciones",
  read_only: "Solo consulta",
  maintenance: "Mantenimiento",
};

export interface MaintenanceNotice {
  revision: number;
  mode: Exclude<MaintenanceMode, "normal">;
  title: string;
  message: string;
  nextUpdateAt: string | null;
  updatedAt: string | null;
}

export interface MaintenanceState {
  revision: number;
  mode: MaintenanceMode;
  title: string;
  message: string;
  reason: string;
  tenantIds: string[];
  nextUpdateAt: string | null;
  updatedAt: string | null;
  updatedBy: { id: string | null; name: string } | null;
}

export interface MaintenanceHistoryEntry {
  before: MaintenanceState;
  after: MaintenanceState;
}

export interface HealthCheck {
  key: string;
  label: string;
  status: "ok" | "warning" | "error";
  detail: string;
  action: string;
}

export function formatMaintenanceDate(value: string): string {
  return new Date(value).toLocaleString("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });
}
