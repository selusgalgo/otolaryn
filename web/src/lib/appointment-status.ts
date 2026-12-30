import type { AppointmentStatus } from "@/lib/types";

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Programada",
  confirmed: "Confirmada",
  arrived: "Ha llegado",
  in_consultation: "En consulta",
  completed: "Completada",
  cancelled: "Cancelada",
  no_show: "No presentado",
};

// En el orden en que avanza una cita.
export const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  "scheduled",
  "confirmed",
  "arrived",
  "in_consultation",
  "completed",
  "cancelled",
  "no_show",
];

// Cambios de un clic desde Inicio y la Agenda: solo hacia delante. Volver
// atrás o cancelar se hace desde «Editar», que ofrece todos los estados.
const QUICK_NEXT: Partial<Record<AppointmentStatus, AppointmentStatus[]>> = {
  scheduled: ["arrived", "in_consultation", "completed", "no_show"],
  confirmed: ["arrived", "in_consultation", "completed", "no_show"],
  arrived: ["in_consultation", "completed"],
  in_consultation: ["completed"],
};

export function quickNextStatuses(
  status: AppointmentStatus,
): AppointmentStatus[] {
  return QUICK_NEXT[status] ?? [];
}

// Los estados desde los que se ofrece un cambio de un clic: a ellos vuelve
// «Deshacer».
export const QUICK_FROM_STATUSES = Object.keys(
  QUICK_NEXT,
) as AppointmentStatus[];

// A los que vuelve «Deshacer» tras cancelar: el que tuviera, sea cual sea.
export const UNDO_CANCEL_STATUSES: AppointmentStatus[] =
  APPOINTMENT_STATUSES.filter((status) => status !== "cancelled");

// Los que se pueden pedir con un clic, de cualquier estado.
export const QUICK_STATUSES: AppointmentStatus[] = [
  "arrived",
  "in_consultation",
  "completed",
  "no_show",
];
