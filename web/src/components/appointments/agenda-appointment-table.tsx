"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AppointmentRowActions } from "@/components/appointments/appointment-row-actions";
import { AppointmentStatusActions } from "@/components/appointments/appointment-status-actions";
import {
  AppointmentStatusBadge,
  UrgentTag,
} from "@/components/appointments/appointment-status-badge";
import { parseDateKey } from "@/lib/calendar-grid";
import {
  clinicTimeInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, AppointmentType } from "@/lib/types";
import { cn } from "@/lib/utils";

// Las citas guardadas, debajo del calendario: las del día activo o, si se
// pide, las de todo el mes visible. Ya llegan acotadas al profesional.
export function AgendaAppointmentTable({
  dateKey,
  appointments,
  wholeMonth,
  onToggleWholeMonth,
  practitioners,
  practitionerId,
  durationOptions,
  appointmentTypes,
  canDelete,
  canStartConsultation = false,
}: {
  dateKey: string;
  appointments: Appointment[];
  wholeMonth: boolean;
  onToggleWholeMonth: () => void;
  practitioners?: PractitionerOption[] | null;
  practitionerId?: string;
  durationOptions: number[];
  appointmentTypes?: AppointmentType[];
  canDelete: boolean;
  canStartConsultation?: boolean;
}) {
  const date = parseDateKey(dateKey);
  const title = wholeMonth
    ? `Citas de ${date.toLocaleDateString("es-ES", { month: "long" })}`
    : `Citas del ${date.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}`;
  const rows = [...appointments].sort(
    (a, b) =>
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
  );
  const activeCount = rows.filter((a) => a.status !== "cancelled").length;
  // Con un profesional filtrado, o siendo el único (rol profesional), el
  // nombre en cada fila no aporta nada.
  const showPractitioner = practitioners != null && !practitionerId;

  return (
    <Card>
      <CardContent className="space-y-3 px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">
            {title}{" "}
            <span className="font-normal text-muted-foreground">
              ({activeCount})
            </span>
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleWholeMonth}
          >
            {wholeMonth ? "Ver solo el día marcado" : "Ver todo el mes"}
          </Button>
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {wholeMonth ? "No hay citas este mes." : "No hay citas este día."}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{wholeMonth ? "Fecha y hora" : "Hora"}</TableHead>
                <TableHead>Paciente</TableHead>
                <TableHead>Duración</TableHead>
                {showPractitioner && <TableHead>Profesional</TableHead>}
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((appointment) => (
                <TableRow
                  key={appointment.id}
                  className={cn(
                    appointment.status === "cancelled" && "opacity-60",
                  )}
                >
                  <TableCell>
                    <Link
                      href={"/appointments/" + appointment.id}
                      className="font-medium tabular-nums hover:underline"
                    >
                      {wholeMonth &&
                        formatInClinicTimeZone(appointment.scheduledAt, {
                          weekday: "short",
                          day: "numeric",
                        }) + " · "}
                      {clinicTimeInputValue(appointment.scheduledAt)}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={"/patients/" + appointment.patientId}
                      className="hover:underline"
                    >
                      {appointment.patientName ?? "Paciente"}
                    </Link>
                  </TableCell>
                  <TableCell>{appointment.durationMinutes} min</TableCell>
                  {showPractitioner && (
                    <TableCell>
                      {appointment.practitionerName
                        ? withHonorific(
                            appointment.practitionerName,
                            appointment.practitionerHonorific,
                          )
                        : "—"}
                    </TableCell>
                  )}
                  <TableCell className="space-y-2">
                    <div className="flex flex-wrap gap-1">
                      <AppointmentStatusBadge status={appointment.status} />
                      {appointment.outOfHoursUrgent && <UrgentTag />}
                    </div>
                    <AppointmentStatusActions
                      appointmentId={appointment.id}
                      status={appointment.status}
                      patientName={appointment.patientName ?? undefined}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <AppointmentRowActions
                      appointment={appointment}
                      patientName={appointment.patientName ?? undefined}
                      practitioners={practitioners}
                      durationOptions={durationOptions}
                      appointmentTypes={appointmentTypes}
                      canDelete={canDelete}
                      canStartConsultation={canStartConsultation}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
