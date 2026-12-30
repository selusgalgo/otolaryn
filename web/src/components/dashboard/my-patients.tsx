"use client";

import Link from "next/link";
import { AppointmentLink } from "@/components/appointments/appointment-link";
import { AppointmentList } from "@/components/appointments/appointment-list";
import { AppointmentNextButton } from "@/components/appointments/appointment-next-button";
import { useAppointmentPanel } from "@/components/appointments/appointment-panel";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { agendaHref } from "@/lib/agenda-period";
import { daySummary } from "@/lib/appointment-next-step";
import {
  clinicTimeInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { nextPatient } from "@/lib/home-day";
import type { AgendaAppointment, TodayDashboard } from "@/lib/types";

// Blanco sobre el azul de la tarjeta.
const ON_PRIMARY =
  "h-11 flex-1 border-white/60 bg-transparent text-primary-foreground hover:border-white hover:bg-white/15 hover:text-primary-foreground focus-visible:border-white focus-visible:ring-white/50 sm:h-9 sm:flex-none";

function whenLabel(appointment: AgendaAppointment, now: string): string {
  const time = clinicTimeInputValue(appointment.scheduledAt);
  if (appointment.status === "in_consultation") return "En consulta ahora";
  if (appointment.status === "arrived") {
    return `Ya está esperando · cita a las ${time}`;
  }
  return Date.parse(appointment.scheduledAt) < Date.parse(now)
    ? `Tenía cita a las ${time} y no consta que haya llegado`
    : `Siguiente, a las ${time}`;
}

function lastVisitLabel(
  patientId: string,
  lastVisits: TodayDashboard["lastVisits"],
  now: string,
): string | null {
  if (!lastVisits || !(patientId in lastVisits)) return null;
  const last = lastVisits[patientId];
  if (!last) return "Sin consultas anteriores";
  const year = (iso: string) =>
    formatInClinicTimeZone(iso, { year: "numeric" });
  return `Última visita: ${formatInClinicTimeZone(last, {
    day: "numeric",
    month: "long",
    ...(year(last) === year(now) ? {} : { year: "numeric" }),
  })}`;
}

function NextPatientCard({
  appointment,
  lastVisits,
  tools,
  now,
  onOpen,
}: {
  appointment: AgendaAppointment;
  lastVisits: TodayDashboard["lastVisits"];
  tools: AppointmentTools;
  now: string;
  onOpen: (id: string) => void;
}) {
  const reason = appointment.notes?.trim();
  const name = appointment.patientName ?? "Paciente dado de baja";
  const lastVisit = lastVisitLabel(appointment.patientId, lastVisits, now);
  return (
    <section
      aria-labelledby="next-patient"
      className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-primary p-5 text-primary-foreground shadow-sm"
    >
      <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm">
        <p>{whenLabel(appointment, now)}</p>
        <h2 id="next-patient" className="text-xl font-semibold">
          <span className="sr-only">Paciente siguiente: </span>
          {name}
        </h2>
        <p>
          {[
            appointment.appointmentTypeName,
            `${appointment.durationMinutes} min`,
            lastVisit,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {reason && <p className="line-clamp-2">Motivo: {reason}</p>}
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <AppointmentNextButton
          appointment={appointment}
          viewer={tools.viewer}
          todayKey={tools.todayKey}
          prominent
          className="basis-full bg-white text-primary shadow-none hover:bg-white/90 hover:shadow-none focus-visible:border-white focus-visible:ring-white/50 sm:basis-auto"
        />
        {appointment.patientName && (
          <Button asChild variant="outline" className={ON_PRIMARY}>
            <Link href={`/patients/${appointment.patientId}`}>Ver ficha</Link>
          </Button>
        )}
        <Button asChild variant="outline" className={ON_PRIMARY}>
          <AppointmentLink
            appointmentId={appointment.id}
            onOpen={onOpen}
            aria-label={`Ver la cita de ${name}`}
          >
            Ver cita
          </AppointmentLink>
        </Button>
      </div>
    </section>
  );
}

// Inicio de quien pasa consulta: a quién le toca, con un solo botón para
// empezar, y debajo el resto de su día.
export function MyPatients({
  appointments,
  lastVisits,
  tools,
  now,
}: {
  // Las suyas de hoy.
  appointments: AgendaAppointment[];
  lastVisits: TodayDashboard["lastVisits"];
  tools: AppointmentTools;
  // La hora del servidor: la misma al pintar en los dos sitios.
  now: string;
}) {
  const { open, panel } = useAppointmentPanel(appointments, tools);
  const next = nextPatient(appointments);
  const rest = appointments.filter((a) => a.id !== next?.id);
  const { total, done } = daySummary(appointments);
  return (
    <>
      {next ? (
        <NextPatientCard
          appointment={next}
          lastVisits={lastVisits}
          tools={tools}
          now={now}
          onOpen={open}
        />
      ) : (
        <Card>
          <CardContent>
            {total > 0 ? (
              <EmptyState title="Has terminado por hoy">
                No te quedan pacientes por atender.
              </EmptyState>
            ) : (
              <EmptyState
                title="Hoy no tienes citas"
                action={
                  <Link
                    href={agendaHref(tools.todayKey, undefined, "week")}
                    className="font-medium text-foreground underline"
                  >
                    Ver la semana en la Agenda
                  </Link>
                }
              />
            )}
          </CardContent>
        </Card>
      )}
      {rest.length > 0 && (
        <Card className="gap-0 overflow-hidden py-0">
          <div className="border-b px-4 py-3">
            <h2 className="text-base font-semibold">
              {next
                ? "El resto de tus pacientes de hoy"
                : "Tus pacientes de hoy"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {done} de {total} atendidos
            </p>
          </div>
          <AppointmentList
            label="Tus citas de hoy"
            appointments={rest}
            tools={tools}
            showPractitioner={false}
            onOpen={open}
          />
        </Card>
      )}
      {panel}
    </>
  );
}
