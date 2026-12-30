"use client";

import Link from "next/link";
import { AppointmentLink } from "@/components/appointments/appointment-link";
import { AppointmentNextButton } from "@/components/appointments/appointment-next-button";
import {
  AppointmentRowActions,
  type AppointmentTools,
} from "@/components/appointments/appointment-row-actions";
import {
  AppointmentStatusBadge,
  UrgentTag,
} from "@/components/appointments/appointment-status-badge";
import { clinicTimeInputValue } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { AgendaAppointment } from "@/lib/types";
import { cn } from "@/lib/utils";

function AppointmentListItem({
  appointment,
  tools,
  showPractitioner,
  onOpen,
  className,
}: {
  appointment: AgendaAppointment;
  tools: AppointmentTools;
  showPractitioner: boolean;
  onOpen: (id: string) => void;
  className?: string;
}) {
  const time = clinicTimeInputValue(appointment.scheduledAt);
  const patientName = appointment.patientName ?? "Paciente dado de baja";
  const reason = appointment.notes?.trim();
  return (
    // Toda la fila abre la cita, salvo el nombre, que lleva a la ficha, y los
    // botones. Dos enlaces anidados no son HTML válido, así que el de la cita
    // cubre la fila con un pseudo-elemento y lo demás va por encima (z-10).
    <li
      className={cn(
        "relative flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm hover:bg-muted/50",
        appointment.status === "cancelled" && "opacity-60",
        className,
      )}
    >
      <AppointmentLink
        appointmentId={appointment.id}
        onOpen={onOpen}
        aria-label={`${time}, ver la cita de ${patientName}`}
        className="w-11 shrink-0 self-start font-semibold tabular-nums outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset sm:self-center"
      >
        {time}
      </AppointmentLink>
      {/* En el móvil, el nombre ocupa el resto de su línea: el estado y los
          botones bajan juntos a la siguiente en vez de estrujarlo. */}
      <div className="min-w-40 flex-1 basis-[calc(100%-4rem)] sm:basis-0">
        {appointment.patientName ? (
          <Link
            href={`/patients/${appointment.patientId}`}
            className="relative z-10 font-medium hover:underline"
          >
            {appointment.patientName}
          </Link>
        ) : (
          <span className="font-medium">{patientName}</span>
        )}
        <p className="text-xs text-muted-foreground">
          <span>
            {appointment.appointmentTypeName
              ? `${appointment.appointmentTypeName}, ${appointment.durationMinutes} min`
              : `${appointment.durationMinutes} min`}
          </span>
          {showPractitioner && (
            <>
              {" · "}
              <span>
                {appointment.practitionerName
                  ? withHonorific(
                      appointment.practitionerName,
                      appointment.practitionerHonorific,
                    )
                  : "Sin profesional asignado"}
              </span>
            </>
          )}
        </p>
        {reason && (
          <p className="line-clamp-1 text-xs text-muted-foreground">
            <span title={reason}>Motivo: {reason}</span>
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1 sm:w-36">
        <AppointmentStatusBadge status={appointment.status} />
        {appointment.outOfHoursUrgent && <UrgentTag />}
      </div>
      <div className="relative z-10 flex flex-1 items-center justify-end gap-1 sm:w-52 sm:flex-none">
        <AppointmentNextButton
          appointment={appointment}
          viewer={tools.viewer}
          todayKey={tools.todayKey}
          className="flex-1 sm:flex-none"
        />
        <AppointmentRowActions appointment={appointment} tools={tools} />
      </div>
    </li>
  );
}

// Las citas de un día, por hora. La misma lista en Inicio y en la Agenda: en
// el ordenador, una línea por cita; en el móvil, una tarjeta con su botón a
// todo el ancho.
export function AppointmentList({
  appointments,
  tools,
  showPractitioner,
  onOpen,
  label,
  rowClassName,
}: {
  appointments: AgendaAppointment[];
  tools: AppointmentTools;
  showPractitioner: boolean;
  onOpen: (id: string) => void;
  label: string;
  // Inicio da más aire a sus tarjetas que la Agenda.
  rowClassName?: string;
}) {
  const rows = [...appointments].sort(
    (a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt),
  );
  return (
    <ul aria-label={label} className="divide-y">
      {rows.map((appointment) => (
        <AppointmentListItem
          key={appointment.id}
          appointment={appointment}
          tools={tools}
          showPractitioner={showPractitioner}
          onOpen={onOpen}
          className={rowClassName}
        />
      ))}
    </ul>
  );
}
