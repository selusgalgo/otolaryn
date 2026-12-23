import { clinicDateInputValue } from "@/lib/clinic-time";
import type {
  Appointment,
  AppointmentStatus,
  ClinicalEntryStatus,
} from "@/lib/types";

// «Iniciar consulta» (fase 2): una cita cancelada o no presentada no tiene
// consulta (la API responde 409). Aparte del botón (componente de cliente)
// para poder usarlo también en páginas de servidor.
export function canStartConsultation(
  appointment: Pick<Appointment, "status">,
): boolean {
  return appointment.status !== "cancelled" && appointment.status !== "no_show";
}

// El mismo botón abre la consulta que ya tenga la cita: que diga lo que va a
// hacer. Una cita completada decía «Iniciar consulta» y abría la ya firmada.
export function consultationActionLabel(
  status: ClinicalEntryStatus | null | undefined,
): string {
  if (status === "borrador") return "Seguir consulta";
  if (status === "firmada" || status === "historica") return "Ver consulta";
  return "Iniciar consulta";
}

// Sin cerrar: pendientes, con el paciente en la clínica o ya en consulta (lo
// mismo que OPEN_APPOINTMENT_STATUSES en la API).
const OPEN: AppointmentStatus[] = [
  "scheduled",
  "confirmed",
  "arrived",
  "in_consultation",
];
const PRIORITY: Partial<Record<AppointmentStatus, number>> = {
  in_consultation: 0,
  arrived: 1,
};

// La cita de hoy (día de la clínica) del paciente que sigue abierta: la ficha
// empieza la consulta desde ella para que, al firmar, la cita quede
// «Completada». Antes «Nueva consulta» no salía de la cita, que se quedaba
// abierta y acababa en «citas sin cerrar». Con varias, la que ya está en
// consulta, luego la de quien ya ha llegado y luego la más cercana a ahora.
export function todaysOpenAppointment<
  T extends Pick<Appointment, "status" | "scheduledAt">,
>(appointments: T[], now = new Date()): T | null {
  const today = clinicDateInputValue(now.toISOString());
  const distance = (a: T) =>
    Math.abs(Date.parse(a.scheduledAt) - now.getTime());
  return (
    appointments
      .filter(
        (a) =>
          OPEN.includes(a.status) &&
          clinicDateInputValue(a.scheduledAt) === today,
      )
      .sort(
        (a, b) =>
          (PRIORITY[a.status] ?? 2) - (PRIORITY[b.status] ?? 2) ||
          distance(a) - distance(b),
      )[0] ?? null
  );
}
