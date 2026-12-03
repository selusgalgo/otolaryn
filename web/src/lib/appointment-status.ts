import type { AppointmentStatus } from "@/lib/types";

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Programada",
  confirmed: "Confirmada",
  completed: "Completada",
  cancelled: "Cancelada",
  no_show: "No presentado",
};

export const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  "scheduled",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
];

// Citas que aún no han tenido lugar: se pueden mover arrastrándolas.
export function isPendingAppointment(status: AppointmentStatus): boolean {
  return status === "scheduled" || status === "confirmed";
}
