"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AppointmentLink } from "@/components/appointments/appointment-link";
import { AppointmentList } from "@/components/appointments/appointment-list";
import { AppointmentNextButton } from "@/components/appointments/appointment-next-button";
import { useAppointmentPanel } from "@/components/appointments/appointment-panel";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { Button } from "@/components/ui/button";
import { HOME_MAIN, HOME_SPOT } from "@/components/dashboard/home-grid";
import {
  ON_NAVY_PRIMARY,
  SPOTLIGHT,
} from "@/components/dashboard/spotlight-card";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { agendaHref } from "@/lib/agenda-period";
import { daySummary } from "@/lib/appointment-next-step";
import {
  clinicTimeInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { nextPatient, TODAY_PATIENTS_ID } from "@/lib/home-day";
import type { AgendaAppointment, TodayDashboard } from "@/lib/types";
import { cn } from "@/lib/utils";

// Los botones secundarios, blanco sobre el azul marino de la tarjeta.
const ON_NAVY =
  "h-11 flex-1 border-white/60 bg-transparent text-nav-foreground hover:border-white hover:bg-white/15 hover:text-nav-foreground focus-visible:border-white focus-visible:ring-white/50";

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
    // Lo más importante del día de quien pasa consulta: la tarjeta destacada.
    <section
      aria-labelledby="next-patient"
      className={cn(SPOTLIGHT, "space-y-4")}
    >
      <div className="min-w-0 space-y-1 text-sm">
        <p className="text-nav-foreground/70">{whenLabel(appointment, now)}</p>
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
      <div className="flex flex-wrap items-center gap-2">
        <AppointmentNextButton
          appointment={appointment}
          viewer={tools.viewer}
          todayKey={tools.todayKey}
          prominent
          className={cn(ON_NAVY_PRIMARY, "basis-full sm:h-11")}
        />
        {appointment.patientName && (
          <Button asChild variant="outline" className={ON_NAVY}>
            <Link href={`/patients/${appointment.patientId}`}>Ver ficha</Link>
          </Button>
        )}
        <Button asChild variant="outline" className={ON_NAVY}>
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
  children,
}: {
  // Las suyas de hoy.
  appointments: AgendaAppointment[];
  lastVisits: TodayDashboard["lastVisits"];
  tools: AppointmentTools;
  // La hora del servidor: la misma al pintar en los dos sitios.
  now: string;
  // Lo que va debajo de su lista, en la misma columna.
  children?: ReactNode;
}) {
  const { open, panel } = useAppointmentPanel(appointments, tools);
  const next = nextPatient(appointments);
  const rest = appointments.filter((a) => a.id !== next?.id);
  const { total, done } = daySummary(appointments);
  // Dos piezas de la rejilla de Inicio: el paciente siguiente, destacado, y la
  // columna de lo de hoy.
  return (
    <>
      {next && (
        <div className={HOME_SPOT}>
          <NextPatientCard
            appointment={next}
            lastVisits={lastVisits}
            tools={tools}
            now={now}
            onOpen={open}
          />
        </div>
      )}
      <div id={TODAY_PATIENTS_ID} className={cn(HOME_MAIN, "scroll-mt-4")}>
        {!next && (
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
            <div className="border-b px-(--card-spacing) py-4">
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
        {children}
        {panel}
      </div>
    </>
  );
}
