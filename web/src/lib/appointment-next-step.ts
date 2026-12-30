import {
  APPOINTMENT_STATUS_LABELS,
  quickNextStatuses,
} from "@/lib/appointment-status";
import { clinicDateInputValue, clinicTimeInputValue } from "@/lib/clinic-time";
import {
  canStartConsultation,
  consultationActionLabel,
} from "@/lib/start-consultation";
import type { Appointment, AppointmentStatus, Role } from "@/lib/types";

// Quién mira las citas, para saber qué paso le toca a él. Solo decide qué se
// enseña: los permisos los comprueba la API.
export interface AgendaViewer {
  userId: string | null;
  // Profesional: todas las citas que ve son suyas.
  ownAgenda: boolean;
  // Profesionales y administradores: abrir la consulta de una cita.
  canConsult: boolean;
  // Administradores y Recepción: eliminar una cita.
  canDelete: boolean;
}

export function agendaViewer(role: Role, userId?: string): AgendaViewer {
  return {
    userId: userId ?? null,
    ownAgenda: role === "profesional",
    canConsult: role === "admin" || role === "profesional",
    canDelete: role === "admin" || role === "recepcion",
  };
}

export type NextStep =
  | { kind: "status"; to: AppointmentStatus; label: string; highlight: boolean }
  | { kind: "consultation"; label: string; highlight: boolean };

// Lo que dice el botón de cada cambio de estado: lo que va a hacer, con su
// verbo. «Ha llegado» es el estado en que queda; como botón, junto a la
// etiqueta de otra cita que ya dice «Ha llegado», parecía que ya había llegado.
const STEP_LABELS: Partial<Record<AppointmentStatus, string>> = {
  arrived: "Marcar llegada",
  in_consultation: "Pasar a consulta",
};

export function statusStepLabel(to: AppointmentStatus): string {
  return STEP_LABELS[to] ?? APPOINTMENT_STATUS_LABELS[to];
}

type StepAppointment = Pick<
  Appointment,
  "status" | "scheduledAt" | "practitionerId" | "consultationStatus"
>;

// El paso siguiente de una cita, uno solo: lo demás va en su menú. A quien la
// atiende le toca la consulta; a los demás, que se sepa que el paciente ha
// llegado, que ha pasado y que ha terminado. Una cita de otro día que quedó
// abierta solo se puede cerrar, y una que aún no ha llegado no pide nada.
export function appointmentNextStep(
  appointment: StepAppointment,
  viewer: AgendaViewer,
  todayKey: string,
): NextStep | null {
  const { status, consultationStatus } = appointment;
  if (!canStartConsultation(appointment)) return null;
  const attends =
    viewer.canConsult &&
    (viewer.ownAgenda ||
      (!!viewer.userId && appointment.practitionerId === viewer.userId));
  const consultation: NextStep = {
    kind: "consultation",
    label: consultationActionLabel(consultationStatus),
    // Destaca a quien está esperando; el resto, sin color.
    highlight: status === "arrived",
  };
  const closed =
    consultationStatus === "firmada" || consultationStatus === "historica";
  if (viewer.canConsult && closed) {
    return { ...consultation, highlight: false };
  }
  if (attends && consultationStatus === "borrador") return consultation;
  if (status === "completed") return null;

  const day = clinicDateInputValue(appointment.scheduledAt);
  if (day > todayKey) return null;
  const step = (to: AppointmentStatus, highlight = false): NextStep => ({
    kind: "status",
    to,
    label: statusStepLabel(to),
    highlight,
  });
  if (day < todayKey) return step("completed");
  if (attends) return consultation;
  if (status === "arrived") return step("in_consultation", true);
  if (status === "in_consultation") return step("completed");
  return step("arrived");
}

// Los demás cambios de estado de un clic, para el menú. En una cita que aún no
// es, ninguno; en una de otro día, solo si se atendió o no vino.
export function otherStatusSteps(
  appointment: StepAppointment,
  next: NextStep | null,
  todayKey: string,
): AppointmentStatus[] {
  const day = clinicDateInputValue(appointment.scheduledAt);
  if (day > todayKey) return [];
  return quickNextStatuses(appointment.status).filter(
    (to) =>
      !(next?.kind === "status" && next.to === to) &&
      (day === todayKey || to === "completed" || to === "no_show"),
  );
}

// Cómo va el día: cuántas citas hay, cuántas han terminado y cuál es la
// próxima que falta por atender.
export function daySummary<
  T extends Pick<Appointment, "status" | "scheduledAt">,
>(appointments: T[], now = new Date()) {
  const active = appointments.filter((a) => a.status !== "cancelled");
  const waiting = active
    .filter((a) => a.status === "scheduled" || a.status === "confirmed")
    .filter((a) => Date.parse(a.scheduledAt) >= now.getTime())
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  return {
    total: active.length,
    done: active.filter((a) => a.status === "completed").length,
    next: waiting[0] ?? null,
  };
}

// «8 citas, la próxima a las 10:30», para el encabezado de Inicio.
export function daySummaryText(
  appointments: Pick<Appointment, "status" | "scheduledAt">[],
  now = new Date(),
): string {
  const { total, next } = daySummary(appointments, now);
  if (total === 0) return "Sin citas hoy";
  const count = total === 1 ? "1 cita" : `${total} citas`;
  return next
    ? `${count}, la próxima a las ${clinicTimeInputValue(next.scheduledAt)}`
    : count;
}
