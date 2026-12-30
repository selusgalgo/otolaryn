"use client";

import { useState, useTransition } from "react";
import { CancelAppointmentModal } from "@/components/appointments/cancel-appointment-button";
import { EditAppointmentModal } from "@/components/appointments/edit-appointment-dialog";
import { Button } from "@/components/ui/button";
import {
  getAppointmentToEditAction,
  type AppointmentToEdit,
} from "@/lib/actions/appointments";

// Las dos salidas de una cita que ya no cabe en el horario: otra hora o
// cancelarla, sin salir de la lista. La lista no trae la cita entera, así que
// se pide al ir a cambiarla.
export function RelocateActions({
  appointmentId,
  // Sin nombre, el paciente está de baja: solo queda cancelar.
  patientName,
}: {
  appointmentId: string;
  patientName?: string;
}) {
  const [editing, setEditing] = useState<AppointmentToEdit | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();
  const of = patientName ? ` de ${patientName}` : "";

  function openEdit() {
    if (loading) return;
    setError("");
    startLoading(async () => {
      const result = await getAppointmentToEditAction(appointmentId);
      if (result.data) setEditing(result.data);
      else setError(result.error ?? "No se ha podido abrir la cita.");
    });
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {patientName && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            // Sin «disabled»: perdería el foco y no volvería aquí al cerrar.
            aria-disabled={loading}
            aria-haspopup="dialog"
            aria-label={`Cambiar hora de la cita${of}`}
            onClick={openEdit}
            className="h-11 sm:h-8"
          >
            {loading ? "Abriendo..." : "Cambiar hora"}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-haspopup="dialog"
          aria-label={`Cancelar cita${of}`}
          onClick={() => setCancelOpen(true)}
          className="h-11 sm:h-8"
        >
          Cancelar cita
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {editing && (
        <EditAppointmentModal
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          patientName={patientName}
          startWithSlots
          {...editing}
        />
      )}
      {/* Sin «Deshacer»: una cita fuera del horario no se podría volver a
          dar tal cual (el servidor comprueba el hueco al reactivarla). */}
      <CancelAppointmentModal
        id={appointmentId}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />
    </div>
  );
}
