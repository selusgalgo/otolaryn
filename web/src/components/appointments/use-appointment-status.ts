"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  setAppointmentStatusAction,
  undoAppointmentStatusAction,
} from "@/lib/actions/appointments";
import { APPOINTMENT_STATUS_LABELS } from "@/lib/appointment-status";
import type { AppointmentStatus } from "@/lib/types";

// Cuánto se queda el aviso con «Deshacer».
const UNDO_TOAST_MS = 10_000;

// Cambiar el estado de una cita con un clic: sin confirmar, pero con un aviso
// que permite deshacerlo. Equivocarse de botón no deja la cita mal.
export function useAppointmentStatus({
  appointmentId,
  status,
  patientName,
  onChanged,
}: {
  appointmentId: string;
  status: AppointmentStatus;
  patientName?: string;
  // Inicio guarda las citas del mes en su propio estado: así se entera del
  // cambio sin volver a pedirlas. La Agenda se refresca sola (revalidatePath).
  onChanged?: (status: AppointmentStatus) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState<AppointmentStatus | null>(null);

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

  // onError: dónde se enseña si falla; sin él, en un aviso.
  function change(
    to: AppointmentStatus,
    onError: (message: string) => void = (message) => toast.error(message),
  ) {
    const previous = status;
    setSaving(to);
    startTransition(async () => {
      const result = await setAppointmentStatusAction(appointmentId, to);
      setSaving(null);
      if (result.error) {
        onError(result.error);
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

  return { change, pending, saving };
}
