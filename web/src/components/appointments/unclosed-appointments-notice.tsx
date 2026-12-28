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
import { NoticeDetails } from "@/components/ui/notice";
import { cn } from "@/lib/utils";

// Citas que ya pasaron y nadie cerró: siguen «Programada», «Confirmada», «Ha
// llegado» o «En consulta». Cada una se cierra aquí mismo con un clic.
export function UnclosedAppointmentsNotice({
  unclosed,
}: {
  unclosed: UnclosedAppointments;
}) {
  const { total } = unclosed;
  if (total === 0) return null;
  return (
    <NoticeDetails
      icon={ClockIcon}
      title={
        total === 1 ? "Hay 1 cita sin cerrar" : `Hay ${total} citas sin cerrar`
      }
    >
      <UnclosedAppointmentsList
        unclosed={unclosed}
        listClassName="max-h-80 overflow-y-auto"
      />
    </NoticeDetails>
  );
}

// La misma lista, también en lo pendiente de Inicio.
export function UnclosedAppointmentsList({
  unclosed: { total, data },
  listClassName,
}: {
  unclosed: UnclosedAppointments;
  listClassName?: string;
}) {
  return (
    <>
      <p>
        Pasaron en los últimos 30 días y no se marcaron como completadas ni como
        no presentadas.
        {total > data.length &&
          ` Se muestran las ${data.length} más recientes.`}
      </p>
      <ul className={cn("mt-2 space-y-3", listClassName)}>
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
              <span className="text-muted-foreground">
                {withHonorific(a.practitionerName, a.practitionerHonorific)}
              </span>
            )}
            <AppointmentStatusBadge status={a.status} />
            <AppointmentStatusActions
              appointmentId={a.id}
              status={a.status}
              patientName={a.patientName ?? undefined}
              // Ya pasó: solo queda decir si se atendió o no vino.
              only={["completed", "no_show"]}
              className="basis-full sm:basis-auto"
            />
          </li>
        ))}
      </ul>
    </>
  );
}
