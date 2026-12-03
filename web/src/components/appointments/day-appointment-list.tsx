"use client";

import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { AppointmentRowActions } from "@/components/appointments/appointment-row-actions";
import { AppointmentStatusBadge } from "@/components/appointments/appointment-status-badge";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicTimeInputValue } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";

interface DayAppointmentListProps {
  dateKey: string;
  // Las citas de ese día, ya acotadas al profesional filtrado.
  appointments: Appointment[];
  isClosed: boolean;
  practitioners?: PractitionerOption[] | null;
  practitionerId?: string;
  canDelete: boolean;
}

// Lo que enseña la Agenda en Mes al lado del calendario: las citas del día
// activo con las mismas acciones que daba la tabla, y el botón para crear una
// en ese día.
export function DayAppointmentList({
  dateKey,
  appointments,
  isClosed,
  practitioners,
  practitionerId,
  canDelete,
}: DayAppointmentListProps) {
  const date = parseDateKey(dateKey);
  const title = capitalize(
    date.toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }),
  );
  const weekday = date.toLocaleDateString("es-ES", { weekday: "long" });
  const rows = [...appointments].sort(
    (a, b) =>
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
  );
  const activeCount = rows.filter((a) => a.status !== "cancelled").length;
  // Con un profesional filtrado, o siendo el único (rol profesional), el
  // nombre en cada fila no aporta nada.
  const showPractitioner = practitioners != null && !practitionerId;

  return (
    <Card className="h-fit">
      <CardContent className="space-y-3 px-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {rows.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {activeCount} {activeCount === 1 ? "cita" : "citas"}
            </p>
          )}
        </div>

        {!isClosed && (
          <NewAppointmentDialog
            practitioners={practitioners}
            defaultDate={dateKey}
            listDayFreeSlots
            defaultPractitionerId={practitionerId}
            triggerLabel={`Nueva cita el ${weekday} ${date.getDate()}`}
          />
        )}

        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {isClosed
              ? "La clínica no atiende este día."
              : "No hay citas este día."}
          </p>
        )}

        {rows.length > 0 && (
          <ul className="max-h-96 divide-y lg:max-h-[max(24rem,calc(100dvh-20rem))] overflow-y-auto rounded-md border">
            {rows.map((appointment) => {
              const patientName = appointment.patientName ?? "Paciente";
              return (
                <li
                  key={appointment.id}
                  className={cn(
                    "space-y-1 px-2 py-1.5",
                    appointment.status === "cancelled" && "opacity-60",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Link
                      href={"/appointments/" + appointment.id}
                      className="min-h-6 shrink-0 font-medium tabular-nums hover:underline"
                    >
                      {clinicTimeInputValue(appointment.scheduledAt)}
                    </Link>
                    <Link
                      href={"/patients/" + appointment.patientId}
                      className="block min-h-6 min-w-0 flex-1 truncate hover:underline"
                    >
                      {patientName}
                    </Link>
                    <AppointmentRowActions
                      appointment={appointment}
                      patientName={appointment.patientName ?? undefined}
                      practitioners={practitioners}
                      canDelete={canDelete}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <AppointmentStatusBadge status={appointment.status} />
                    {showPractitioner && appointment.practitionerName && (
                      <span className="text-xs text-muted-foreground">
                        {withHonorific(
                          appointment.practitionerName,
                          appointment.practitionerHonorific,
                        )}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
