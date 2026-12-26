"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { AppointmentNextButton } from "@/components/appointments/appointment-next-button";
import {
  useAppointmentActions,
  type AppointmentTools,
} from "@/components/appointments/appointment-row-actions";
import {
  AppointmentStatusBadge,
  UrgentTag,
} from "@/components/appointments/appointment-status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getAppointmentPatientAction,
  type AppointmentPatient,
} from "@/lib/actions/appointments";
import {
  clinicTimeInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import { allergiesDisplay } from "@/lib/patient-clinical-summary";
import { formatPhone } from "@/lib/phone";
import type { AgendaAppointment } from "@/lib/types";
import { cn } from "@/lib/utils";

// Teléfono y alergias del paciente. Si no se pueden cargar se dice: que no
// salga nada no puede leerse como que no tiene alergias.
function PatientFacts({ patientId }: { patientId: string }) {
  const [state, setState] = useState<{
    patient?: AppointmentPatient;
    error?: string;
  } | null>(null);
  useEffect(() => {
    let current = true;
    getAppointmentPatientAction(patientId).then(
      (result) => current && setState(result),
      () =>
        current &&
        setState({ error: "No se han podido cargar los datos del paciente." }),
    );
    return () => {
      current = false;
    };
  }, [patientId]);

  if (!state) {
    return (
      <p role="status" className="text-muted-foreground">
        Cargando teléfono y alergias…
      </p>
    );
  }
  if (!state.patient) {
    return (
      <p role="alert" className="text-destructive">
        {state.error} Consulta las alergias en su ficha.
      </p>
    );
  }
  const { patient } = state;
  const allergies = allergiesDisplay(patient);
  const phones = [patient.phone, patient.phone2]
    .filter((phone): phone is string => !!phone)
    .map(formatPhone);
  return (
    <>
      <div
        data-tone={allergies.tone}
        className={cn(
          "flex gap-2 rounded-lg border p-3",
          allergies.tone === "alert" &&
            "border-destructive-line bg-destructive-soft",
          allergies.tone === "unknown" && "border-warning-line bg-warning-soft",
        )}
      >
        {allergies.tone !== "ok" && (
          <ExclamationTriangleIcon
            aria-hidden
            className={cn(
              "h-lh w-5 shrink-0",
              allergies.tone === "alert" ? "text-destructive" : "text-warning",
            )}
          />
        )}
        <p className="min-w-0">
          <span className="text-muted-foreground">
            Alergias medicamentosas:{" "}
          </span>
          <span className={cn(allergies.tone === "alert" && "font-semibold")}>
            {allergies.text}
          </span>
          {allergies.detail && (
            <span className="block text-xs text-muted-foreground">
              {allergies.detail}
            </span>
          )}
        </p>
      </div>
      {phones.length > 0 && (
        <p>
          <span className="text-muted-foreground">Teléfono: </span>
          {phones.map((phone, i) => (
            <span key={phone}>
              {i > 0 && ", "}
              {/* Para llamar desde el móvil. */}
              <a
                href={`tel:${phone.replace(/\s+/g, "")}`}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {phone}
              </a>
            </span>
          ))}
        </p>
      )}
    </>
  );
}

function PanelBody({
  appointment,
  tools,
  titleRef,
}: {
  appointment: AgendaAppointment;
  tools: AppointmentTools;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { actions, dialogs } = useAppointmentActions(appointment, tools);
  const start = clinicTimeInputValue(appointment.scheduledAt);
  const end = clinicTimeInputValue(
    new Date(
      Date.parse(appointment.scheduledAt) +
        appointment.durationMinutes * 60_000,
    ).toISOString(),
  );
  const day = formatInClinicTimeZone(appointment.scheduledAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const patientHref = `/patients/${appointment.patientId}`;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
      <div className="space-y-2 pr-8">
        <div className="flex flex-wrap items-center gap-1">
          <AppointmentStatusBadge status={appointment.status} />
          {appointment.outOfHoursUrgent && <UrgentTag />}
        </div>
        <DialogTitle
          ref={titleRef}
          tabIndex={-1}
          className="text-xl font-semibold outline-none"
        >
          {appointment.patientName ?? "Paciente dado de baja"}
        </DialogTitle>
        <DialogDescription asChild>
          <div className="space-y-1 text-sm text-foreground">
            <p className="first-letter:uppercase">
              {day}, de {start} a {end}
            </p>
            <p className="text-muted-foreground">
              {[
                appointment.appointmentTypeName,
                appointment.practitionerName
                  ? withHonorific(
                      appointment.practitionerName,
                      appointment.practitionerHonorific,
                    )
                  : "Sin profesional asignado",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </DialogDescription>
      </div>

      {appointment.patientName && (
        <PatientFacts
          key={appointment.patientId}
          patientId={appointment.patientId}
        />
      )}
      {appointment.notes?.trim() && (
        <p className="whitespace-pre-wrap">
          <span className="text-muted-foreground">Motivo: </span>
          {appointment.notes.trim()}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <AppointmentNextButton
          appointment={appointment}
          viewer={tools.viewer}
          todayKey={tools.todayKey}
          onChanged={tools.onChanged}
          prominent
        />
        {appointment.patientName && (
          <Button asChild variant="outline" className="h-11 sm:h-9">
            <Link href={patientHref}>Ver ficha</Link>
          </Button>
        )}
      </div>

      <ul className="-mx-2 border-t pt-3" aria-label="Más acciones">
        {actions
          .filter((action) => action.id !== "patient")
          .map((action) => (
            <li key={action.id}>
              <Button
                type="button"
                variant="ghost"
                disabled={action.disabled}
                onClick={action.onSelect}
                className={cn(
                  "h-11 w-full justify-start px-2 sm:h-9",
                  action.destructive &&
                    "text-destructive hover:text-destructive",
                )}
              >
                {action.icon}
                {action.label}
              </Button>
            </li>
          ))}
      </ul>
      {dialogs}
    </div>
  );
}

// El panel de una cita, a la derecha: lo que hay que saber del paciente y qué
// se puede hacer, sin salir de Inicio ni de la Agenda. `appointments` son las
// que hay en pantalla: al cambiar una, el panel cambia con ella, y si deja de
// estar (eliminada, movida a otro día) se cierra.
export function useAppointmentPanel(
  appointments: AgendaAppointment[],
  tools: AppointmentTools,
) {
  const [openId, setOpenId] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const open = useCallback((id: string) => {
    openerRef.current = document.activeElement as HTMLElement | null;
    setOpenId(id);
  }, []);
  const appointment = openId
    ? appointments.find((a) => a.id === openId)
    : undefined;

  const panel = appointment && (
    <Dialog open onOpenChange={(next) => !next && setOpenId(null)}>
      <DialogContent
        // Al título, no al primer botón: un Intro de más no debe cambiar nada.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          openerRef.current?.focus();
        }}
        className="top-0 right-0 left-auto flex h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 sm:max-w-md sm:rounded-l-2xl data-open:slide-in-from-right data-open:zoom-in-100"
      >
        <PanelBody
          key={appointment.id}
          appointment={appointment}
          tools={tools}
          titleRef={titleRef}
        />
      </DialogContent>
    </Dialog>
  );
  return { open, panel };
}
