import Link from "next/link";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import {
  clinicDateInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { AppointmentOutsideSchedule } from "@/lib/types";

const REASONS: Record<AppointmentOutsideSchedule["reason"], string> = {
  "practitioner-hours": "no pasa consulta a esa hora",
  absence: "está ausente",
  closure: "la clínica está cerrada",
};

// Cambiar un horario o apuntar unas vacaciones no mueve las citas que ya
// estaban dadas: se quedan donde están y aquí se dice cuáles hay que recolocar.
// Con `practitionerId` (la página de un profesional) solo cuenta las suyas.
export function OutsideScheduleNotice({
  appointments: all,
  practitionerId,
}: {
  appointments: AppointmentOutsideSchedule[];
  practitionerId?: string;
}) {
  const appointments = practitionerId
    ? all.filter((a) => a.practitionerId === practitionerId)
    : all;
  if (appointments.length === 0) return null;
  return (
    <details className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <summary className="cursor-pointer font-medium">
        <ExclamationTriangleIcon className="mr-2 inline size-4 align-text-bottom" />
        {appointments.length === 1
          ? "Hay 1 cita por recolocar"
          : `Hay ${appointments.length} citas por recolocar`}
      </summary>
      <p className="mt-2">
        Se dieron antes de cambiar un horario o de apuntar una ausencia. Siguen
        en la Agenda hasta que las cambies de hora o las canceles.
      </p>
      <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
        {appointments.map((a) => (
          <li key={a.id}>
            <Link
              // La página de la cita no abre si el paciente está de baja; desde
              // su día en la Agenda sí se puede cancelar.
              href={
                a.patientName
                  ? `/appointments/${a.id}`
                  : `/appointments?date=${clinicDateInputValue(a.scheduledAt)}`
              }
              className="font-medium underline"
            >
              {formatInClinicTimeZone(a.scheduledAt, {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
              {" · "}
              {a.patientName ?? "Paciente dado de baja"}
            </Link>
            {" — "}
            {a.practitionerName && a.reason !== "closure"
              ? `${withHonorific(a.practitionerName, a.practitionerHonorific)} `
              : ""}
            {REASONS[a.reason]}
          </li>
        ))}
      </ul>
    </details>
  );
}
