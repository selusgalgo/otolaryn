"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setAppointmentStatusAction } from "@/lib/actions/appointments";
import {
  APPOINTMENT_STATUS_LABELS,
  quickNextStatuses,
} from "@/lib/appointment-status";
import type { AppointmentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AppointmentStatusActionsProps {
  appointmentId: string;
  status: AppointmentStatus;
  patientName?: string;
  // Inicio guarda las citas del mes en su propio estado: así se entera del
  // cambio sin volver a pedirlas. La Agenda se refresca sola (revalidatePath).
  onChanged?: (status: AppointmentStatus) => void;
  className?: string;
}

// Los siguientes pasos de una cita, cada uno a un clic: «Ha llegado», «En
// consulta», «Completada» y «No presentado», según dónde esté.
export function AppointmentStatusActions({
  appointmentId,
  status,
  patientName,
  onChanged,
  className,
}: AppointmentStatusActionsProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const next = quickNextStatuses(status);
  if (next.length === 0) return null;

  function change(to: AppointmentStatus) {
    setError(null);
    startTransition(async () => {
      const result = await setAppointmentStatusAction(appointmentId, to);
      if (result.error) {
        setError(result.error);
      } else {
        onChanged?.(to);
      }
    });
  }

  return (
    <div className={cn("space-y-1", className)}>
      <div
        role="group"
        aria-label={
          patientName
            ? `Cambiar el estado de la cita de ${patientName}`
            : "Cambiar el estado de la cita"
        }
        className="flex flex-wrap gap-1"
      >
        {next.map((to) => (
          <Button
            key={to}
            type="button"
            variant="outline"
            size="xs"
            disabled={pending}
            onClick={() => change(to)}
          >
            {APPOINTMENT_STATUS_LABELS[to]}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
