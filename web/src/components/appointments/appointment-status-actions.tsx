"use client";

import { useState } from "react";
import { useAppointmentStatus } from "@/components/appointments/use-appointment-status";
import { Button } from "@/components/ui/button";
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
  onChanged?: (status: AppointmentStatus) => void;
  // Solo estos cambios, de los que admita su estado.
  only?: AppointmentStatus[];
  className?: string;
  // Para esconder «Marcar como:» donde ya lo dice la columna.
  labelClassName?: string;
}

// Los siguientes pasos de una cita que quedó sin cerrar, cada uno a un clic.
// Con «Marcar como:» delante, para que no se confundan con la etiqueta del
// estado. En las listas de citas hay uno solo (AppointmentNextButton).
export function AppointmentStatusActions({
  appointmentId,
  status,
  patientName,
  onChanged,
  only,
  className,
  labelClassName,
}: AppointmentStatusActionsProps) {
  const { change, pending, saving } = useAppointmentStatus({
    appointmentId,
    status,
    patientName,
    onChanged,
  });
  const [error, setError] = useState<string | null>(null);
  const next = quickNextStatuses(status).filter(
    (to) => !only || only.includes(to),
  );
  if (next.length === 0) return null;

  return (
    <div className={cn("space-y-1", className)}>
      <div
        role="group"
        aria-label={
          patientName
            ? `Cambiar el estado de la cita de ${patientName}`
            : "Cambiar el estado de la cita"
        }
        className="flex flex-wrap items-center gap-2"
      >
        <span className={cn("text-xs text-muted-foreground", labelClassName)}>
          Marcar como:
        </span>
        {next.map((to) => (
          <Button
            key={to}
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            className="h-11 sm:h-8"
            onClick={() => {
              setError(null);
              change(to, setError);
            }}
          >
            {saving === to ? "Guardando..." : APPOINTMENT_STATUS_LABELS[to]}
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
