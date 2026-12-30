"use client";

import { useState, useTransition } from "react";
import { EditAppointmentModal } from "@/components/appointments/edit-appointment-dialog";
import {
  getAppointmentToEditAction,
  type AppointmentToEdit,
} from "@/lib/actions/appointments";

// «Cambiar hora» de una cita desde una lista que no la trae entera (citas por
// recolocar, el buscador de Inicio): se pide al pulsar y se abre directamente
// en los huecos libres. `open` va en el botón; `feedback`, junto a él (el
// error, si lo hay, y el diálogo).
export function useChangeTime({
  appointmentId,
  patientName,
  onClosed,
}: {
  appointmentId: string;
  patientName?: string;
  // Al cerrar el diálogo, se haya cambiado o no.
  onClosed?: () => void;
}) {
  const [editing, setEditing] = useState<AppointmentToEdit | null>(null);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();

  function open() {
    if (loading) return;
    setError("");
    startLoading(async () => {
      const result = await getAppointmentToEditAction(appointmentId);
      if (result.data) setEditing(result.data);
      else setError(result.error ?? "No se ha podido abrir la cita.");
    });
  }

  const feedback = (
    <>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {editing && (
        <EditAppointmentModal
          open
          onOpenChange={(next) => {
            if (next) return;
            setEditing(null);
            onClosed?.();
          }}
          patientName={patientName}
          startWithSlots
          {...editing}
        />
      )}
    </>
  );

  return { open, loading, feedback };
}
