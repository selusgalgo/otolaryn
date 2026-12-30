"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  setAppointmentStatusAction,
  undoAppointmentStatusAction,
  undoCancelAppointmentAction,
} from "@/lib/actions/appointments";
import { APPOINTMENT_STATUS_LABELS } from "@/lib/appointment-status";
import type { AppointmentStatus } from "@/lib/types";

// Cuánto se queda el aviso con «Deshacer».
const UNDO_TOAST_MS = 10_000;

const subject = (patientName?: string) =>
  patientName ? `Cita de ${patientName}` : "Cita";

// El aviso de después de cancelar una cita, con «Deshacer»: la devuelve al
// estado que tenía. Cancelar pide confirmar, pero quien se equivoca de cita
// lo ve justo después, no antes.
export function toastAppointmentCancelled({
  appointmentId,
  previous,
  patientName,
}: {
  appointmentId: string;
  previous: AppointmentStatus;
  patientName?: string;
}) {
  async function undo() {
    const result = await undoCancelAppointmentAction(appointmentId, previous);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(
      `Deshecho: la cita vuelve a estar «${APPOINTMENT_STATUS_LABELS[previous]}».`,
    );
  }
  toast.success(
    `${subject(patientName)}: ${APPOINTMENT_STATUS_LABELS.cancelled}.`,
    {
      duration: UNDO_TOAST_MS,
      action: { label: "Deshacer", onClick: () => void undo() },
    },
  );
}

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
  // Inicio y la Agenda se refrescan solos (revalidatePath): esto es para quien
  // guarde la cita en su propio estado.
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
        `${subject(patientName)}: ${APPOINTMENT_STATUS_LABELS[to]}.`,
        {
          duration: UNDO_TOAST_MS,
          action: { label: "Deshacer", onClick: () => void undo(previous) },
        },
      );
    });
  }

  return { change, pending, saving };
}
