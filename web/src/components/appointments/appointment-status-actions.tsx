"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  setAppointmentStatusAction,
  undoAppointmentStatusAction,
} from "@/lib/actions/appointments";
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

// Cuánto se queda el aviso con «Deshacer».
const UNDO_TOAST_MS = 10_000;

// Los siguientes pasos de una cita, cada uno a un clic: «Ha llegado», «En
// consulta», «Completada» y «No presentado», según dónde esté. Con «Marcar
// como:» delante y del tamaño de un botón normal, para que no se confundan
// con la etiqueta del estado. Sin confirmar, pero con un aviso que permite
// deshacerlo: equivocarse de botón no deja la cita mal.
export function AppointmentStatusActions({
  appointmentId,
  status,
  patientName,
  onChanged,
  className,
}: AppointmentStatusActionsProps) {
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState<AppointmentStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const next = quickNextStatuses(status);
  if (next.length === 0) return null;

  async function undo(previous: AppointmentStatus) {
    const result = await undoAppointmentStatusAction(appointmentId, previous);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    onChanged?.(previous);
    toast.success(
      `Deshecho: la cita vuelve a estar «${APPOINTMENT_STATUS_LABELS[previous]}».`,
    );
  }

  function change(to: AppointmentStatus) {
    const previous = status;
    setError(null);
    setSaving(to);
    startTransition(async () => {
      const result = await setAppointmentStatusAction(appointmentId, to);
      setSaving(null);
      if (result.error) {
        setError(result.error);
        return;
      }
      onChanged?.(to);
      toast.success(
        `${patientName ? `Cita de ${patientName}` : "Cita"}: ${APPOINTMENT_STATUS_LABELS[to]}.`,
        {
          duration: UNDO_TOAST_MS,
          action: { label: "Deshacer", onClick: () => void undo(previous) },
        },
      );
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
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="text-xs text-muted-foreground">Marcar como:</span>
        {next.map((to) => (
          <Button
            key={to}
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => change(to)}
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
