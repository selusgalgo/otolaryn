import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CancelAppointmentButton } from "@/components/appointments/cancel-appointment-button";
import { AppointmentStatusBadge } from "@/components/appointments/appointment-status-badge";
import { DeleteAppointmentButton } from "@/components/appointments/delete-appointment-button";
import { EditAppointmentDialog } from "@/components/appointments/edit-appointment-dialog";
import { ApiError, apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { fetchAppointmentDefaults } from "@/lib/appointment-defaults";
import { getPractitionerOptions } from "@/lib/practitioners";
import type { Appointment, Patient } from "@/lib/types";

function formatDateTime(iso: string): string {
  return formatInClinicTimeZone(iso, { dateStyle: "full", timeStyle: "short" });
}

export default async function AppointmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const me = await getCurrentUser();
  if (me.role === "profesional" && !me.agendaAccess) {
    redirect("/dashboard");
  }

  let appointment: Appointment;
  try {
    appointment = await apiFetch<Appointment>(`/appointments/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      notFound();
    }
    throw err;
  }

  const [patient, practitioners, { durationOptions }] = await Promise.all([
    apiFetch<Patient>(`/patients/${appointment.patientId}`),
    getPractitionerOptions(),
    fetchAppointmentDefaults(),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={`/patients/${patient.id}`}
            className="text-sm text-muted-foreground hover:underline"
          >
            {patient.firstName} {patient.lastName}
          </Link>
          <h1 className="text-2xl font-bold">
            {formatDateTime(appointment.scheduledAt)}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <EditAppointmentDialog
            appointment={appointment}
            patientName={`${patient.firstName} ${patient.lastName}`}
            practitioners={practitioners}
            durationOptions={durationOptions}
          />
          {appointment.status !== "cancelled" && (
            <CancelAppointmentButton id={appointment.id} />
          )}
          {(me.role === "admin" || me.role === "recepcion") && (
            <DeleteAppointmentButton id={appointment.id} />
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos de la cita</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-muted-foreground">Duración</div>
            <div>{appointment.durationMinutes} minutos</div>
          </div>
          <div>
            <div className="text-muted-foreground">Estado</div>
            <div>
              <AppointmentStatusBadge status={appointment.status} />
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-muted-foreground">Notas</div>
            <div>{appointment.notes ?? "—"}</div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
