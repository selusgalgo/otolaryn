import Link from "next/link";
import { ClockIcon } from "@heroicons/react/24/outline";
import { AppointmentStatusActions } from "@/components/appointments/appointment-status-actions";
import { AppointmentStatusBadge } from "@/components/appointments/appointment-status-badge";
import {
  clinicDateInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { UnclosedAppointments } from "@/lib/types";

// Citas que ya pasaron y nadie cerró: siguen «Programada», «Confirmada», «Ha
// llegado» o «En consulta». Cada una se cierra aquí mismo con un clic.
export function UnclosedAppointmentsNotice({
  unclosed,
}: {
  unclosed: UnclosedAppointments;
}) {
  const { total, data } = unclosed;
  if (total === 0) return null;
  return (
    <details className="rounded-2xl border border-sky-300 bg-sky-50 p-4 text-sm text-sky-950">
      <summary className="cursor-pointer font-medium">
        <ClockIcon className="mr-2 inline size-4 align-text-bottom" />
        {total === 1
          ? "Hay 1 cita sin cerrar"
          : `Hay ${total} citas sin cerrar`}
      </summary>
      <p className="mt-2">
        Ya pasaron y no se marcaron como completadas ni como no presentadas.
        {total > data.length &&
          ` Se muestran las ${data.length} más recientes.`}
      </p>
      <ul className="mt-2 max-h-80 space-y-3 overflow-y-auto">
        {data.map((a) => (
          <li
            key={a.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1"
          >
            <Link
              // La página de la cita no abre si el paciente está de baja; su
              // día en la Agenda sí.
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
            {a.practitionerName && (
              <span className="text-sky-900/80">
                {withHonorific(a.practitionerName, a.practitionerHonorific)}
              </span>
            )}
            <AppointmentStatusBadge status={a.status} />
            <AppointmentStatusActions
              appointmentId={a.id}
              status={a.status}
              patientName={a.patientName ?? undefined}
              className="basis-full sm:basis-auto"
            />
          </li>
        ))}
      </ul>
    </details>
  );
}
