"use client";

import {
  ConsultationActionIcon,
  useStartConsultation,
} from "@/components/appointments/start-consultation-button";
import { useAppointmentStatus } from "@/components/appointments/use-appointment-status";
import { Button } from "@/components/ui/button";
import {
  appointmentNextStep,
  type AgendaViewer,
} from "@/lib/appointment-next-step";
import type { AgendaAppointment } from "@/lib/types";
import { cn } from "@/lib/utils";

// El único botón de una cita: su paso siguiente (ver appointmentNextStep). Sin
// nada que hacer, no sale.
export function AppointmentNextButton({
  appointment,
  viewer,
  todayKey,
  onChanged,
  prominent = false,
  className,
}: {
  appointment: AgendaAppointment;
  viewer: AgendaViewer;
  todayKey: string;
  onChanged?: () => void;
  // En el panel de la cita es siempre el botón principal.
  prominent?: boolean;
  className?: string;
}) {
  const status = useAppointmentStatus({
    appointmentId: appointment.id,
    status: appointment.status,
    patientName: appointment.patientName ?? undefined,
    onChanged,
  });
  const consultation = useStartConsultation(appointment.id);
  const next = appointmentNextStep(appointment, viewer, todayKey);
  if (!next) return null;
  const pending =
    next.kind === "status" ? status.pending : consultation.pending;
  return (
    <Button
      type="button"
      size={prominent ? "default" : "sm"}
      variant={prominent || next.highlight ? "default" : "outline"}
      disabled={pending}
      aria-label={
        appointment.patientName
          ? `${next.label}: ${appointment.patientName}`
          : undefined
      }
      onClick={() =>
        next.kind === "status" ? status.change(next.to) : consultation.start()
      }
      className={cn("h-11 sm:h-8", prominent && "sm:h-9", className)}
    >
      {next.kind === "consultation" && (
        <ConsultationActionIcon
          status={appointment.consultationStatus}
          data-icon="inline-start"
        />
      )}
      {pending
        ? next.kind === "status"
          ? "Guardando..."
          : "Abriendo..."
        : next.label}
    </Button>
  );
}
