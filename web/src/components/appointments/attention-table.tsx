import type { ReactNode } from "react";
import Link from "next/link";
import { AppointmentStatusBadge } from "@/components/appointments/appointment-status-badge";
import {
  clinicDateInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { AppointmentStatus, Honorific } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AttentionAppointment {
  id: string;
  scheduledAt: string;
  status: AppointmentStatus;
  patientName: string | null;
  practitionerName: string | null;
  practitionerHonorific: Honorific | null;
}

const COLUMNS = [
  "Paciente",
  "Fecha y hora",
  "Estado",
  "Profesional",
  "Acciones recomendadas",
];

// Las mismas columnas en la cabecera y en cada fila. Depende del ancho de la
// caja y no de la pantalla: la lista sale en la Agenda, en Configuración y en
// un diálogo de Inicio.
const GRID = cn(
  "@2xl:grid-cols-[minmax(0,1.2fr)_8.5rem_minmax(0,1fr)_minmax(0,1fr)_9rem]",
  // Con sitio, los dos botones van en la misma línea.
  "@4xl:grid-cols-[minmax(0,1.2fr)_9rem_minmax(0,1.1fr)_minmax(0,1fr)_16rem]",
);

// Citas que piden que alguien haga algo (sin cerrar, por recolocar): una fila
// por cita, separada de la siguiente por una línea. Donde no caben las
// columnas, cada fila se apila como una tarjeta. Es una tabla hecha con roles
// porque un <table> apilado con CSS deja de serlo para el lector de pantalla.
export function AttentionTable<T extends AttentionAppointment>({
  label,
  appointments,
  detail,
  actions,
  className,
}: {
  label: string;
  appointments: T[];
  // Debajo del estado: por qué está en la lista.
  detail?: (appointment: T) => ReactNode;
  actions: (appointment: T) => ReactNode;
  className?: string;
}) {
  return (
    <div className="@container mt-3">
      <div
        role="table"
        aria-label={label}
        className={cn("rounded-lg border bg-card", className)}
      >
        <div
          role="rowgroup"
          className="sticky top-0 z-10 hidden rounded-t-lg border-b bg-card @2xl:block"
        >
          <div
            role="row"
            className={cn(
              "grid min-h-11 items-center gap-x-4 px-4 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase",
              GRID,
            )}
          >
            {COLUMNS.map((column) => (
              <span key={column} role="columnheader">
                {column}
              </span>
            ))}
          </div>
        </div>
        <div role="rowgroup" className="divide-y">
          {appointments.map((a) => (
            <div
              key={a.id}
              role="row"
              className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 px-4 py-3",
                GRID,
              )}
            >
              <div role="cell" className="col-span-2 min-w-0 @2xl:col-span-1">
                <Link
                  // La página de la cita no abre si el paciente está de baja;
                  // su día en la Agenda sí.
                  href={
                    a.patientName
                      ? `/appointments/${a.id}`
                      : `/appointments?date=${clinicDateInputValue(a.scheduledAt)}`
                  }
                  className="font-medium break-words underline-offset-2 hover:underline"
                >
                  {a.patientName ?? "Paciente dado de baja"}
                </Link>
              </div>
              <div
                role="cell"
                className="self-start tabular-nums @2xl:self-center"
              >
                {formatInClinicTimeZone(a.scheduledAt, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
              <div role="cell" className="min-w-0">
                <AppointmentStatusBadge status={a.status} />
                {detail && (
                  <p className="text-detail text-muted-foreground">
                    {detail(a)}
                  </p>
                )}
              </div>
              <div
                role="cell"
                className="col-span-2 min-w-0 text-muted-foreground @2xl:col-span-1"
              >
                {a.practitionerName
                  ? withHonorific(a.practitionerName, a.practitionerHonorific)
                  : "Sin asignar"}
              </div>
              <div
                role="cell"
                className="col-span-2 mt-1 @2xl:col-span-1 @2xl:mt-0"
              >
                {actions(a)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
