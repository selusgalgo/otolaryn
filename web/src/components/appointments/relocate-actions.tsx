"use client";

import { useState } from "react";
import { CancelAppointmentModal } from "@/components/appointments/cancel-appointment-button";
import { useChangeTime } from "@/components/appointments/use-change-time";
import { Button } from "@/components/ui/button";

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
  const [cancelOpen, setCancelOpen] = useState(false);
  const change = useChangeTime({ appointmentId, patientName });
  const { loading } = change;
  const of = patientName ? ` de ${patientName}` : "";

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
            onClick={change.open}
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
      {change.feedback}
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
