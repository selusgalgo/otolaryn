import { CalendarDaysIcon } from "@heroicons/react/24/outline";
import { notFound, redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CancelAppointmentButton } from "@/components/appointments/cancel-appointment-button";
import {
  AppointmentStatusBadge,
  UrgentTag,
} from "@/components/appointments/appointment-status-badge";
import { DeleteAppointmentMenu } from "@/components/appointments/delete-appointment-button";
import { EditAppointmentDialog } from "@/components/appointments/edit-appointment-dialog";
import { StartConsultationButton } from "@/components/appointments/start-consultation-button";
import { formatPhone } from "@/lib/phone";
import { canStartConsultation } from "@/lib/start-consultation";
import { ApiError, apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import {
  fetchAppointmentDefaults,
  fetchAppointmentTypes,
} from "@/lib/appointment-defaults";
import { getPractitionerOptions } from "@/lib/practitioners";
import { withHonorific } from "@/lib/doctor-name";
import type { Appointment, Patient } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";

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

  const [patient, practitioners, { durationOptions }, appointmentTypes] =
    await Promise.all([
      apiFetch<Patient>(`/patients/${appointment.patientId}`),
      getPractitionerOptions(),
      fetchAppointmentDefaults(),
      fetchAppointmentTypes(),
    ]);

  const phones = [patient.phone, patient.phone2]
    .filter((phone): phone is string => !!phone)
    .map(formatPhone);

  return (
    <div className="space-y-4">
      <PageHeader
        back={{
          href: `/patients/${patient.id}`,
          label: `${patient.firstName} ${patient.lastName}`,
        }}
        title={formatDateTime(appointment.scheduledAt)}
        actions={
          <>
            {/* Profesionales y administradores (la API responde 403 a
                Recepción): abre la consulta de esta cita o la empieza. */}
            {me.role !== "recepcion" && canStartConsultation(appointment) && (
              <StartConsultationButton
                appointmentId={appointment.id}
                consultationStatus={appointment.consultationStatus}
                variant="default"
              />
            )}
            <EditAppointmentDialog
              appointment={appointment}
              patientName={`${patient.firstName} ${patient.lastName}`}
              practitioners={practitioners}
              durationOptions={durationOptions}
              appointmentTypes={appointmentTypes}
            />
            {appointment.status !== "cancelled" && (
              <CancelAppointmentButton
                id={appointment.id}
                status={appointment.status}
                patientName={`${patient.firstName} ${patient.lastName}`}
              />
            )}
            {(me.role === "admin" || me.role === "recepcion") && (
              <DeleteAppointmentMenu id={appointment.id} />
            )}
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle icon={CalendarDaysIcon} accent="sky" className="text-base">
            Datos de la cita
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-12 gap-4 text-sm">
          <div className="col-span-12 min-w-0 sm:col-span-6">
            <div className="text-muted-foreground">Profesional</div>
            <div>
              {appointment.practitionerName
                ? withHonorific(
                    appointment.practitionerName,
                    appointment.practitionerHonorific,
                  )
                : "—"}
            </div>
          </div>
          <div className="col-span-12 min-w-0 sm:col-span-6">
            <div className="text-muted-foreground">Teléfono del paciente</div>
            {/* Enlace tel: para llamar desde el móvil. */}
            <div className="space-x-3">
              {phones.length > 0
                ? phones.map((phone) => (
                    <a
                      key={phone}
                      href={`tel:${phone.replace(/\s+/g, "")}`}
                      className="text-foreground underline-offset-2 hover:underline"
                    >
                      {phone}
                    </a>
                  ))
                : "—"}
            </div>
          </div>
          <div className="col-span-12 min-w-0 sm:col-span-6">
            <div className="text-muted-foreground">Tipo de cita</div>
            <div>{appointment.appointmentTypeName ?? "—"}</div>
          </div>
          <div className="col-span-6 min-w-0">
            <div className="text-muted-foreground">Duración</div>
            <div>{appointment.durationMinutes} minutos</div>
          </div>
          <div className="col-span-6 min-w-0">
            <div className="text-muted-foreground">Estado</div>
            <div className="flex flex-wrap gap-1">
              <AppointmentStatusBadge status={appointment.status} />
              {appointment.outOfHoursUrgent && <UrgentTag />}
            </div>
          </div>
          <div className="col-span-12 min-w-0">
            <div className="text-muted-foreground">Notas</div>
            <div>{appointment.notes ?? "—"}</div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
