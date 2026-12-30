"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toastAppointmentCancelled } from "@/components/appointments/use-appointment-status";
import { cancelAppointmentInPlaceAction } from "@/lib/actions/appointments";
import type { AppointmentStatus } from "@/lib/types";

// Cancelar sin salir de la pantalla: si falla, el error se ve aquí y el
// diálogo sigue abierto. Si va bien, un aviso con «Deshacer» (hace falta
// `status`, el estado al que volvería).
export function CancelAppointmentModal({
  id,
  status,
  patientName,
  open,
  onOpenChange,
  onCancelled,
}: {
  id: string;
  status?: AppointmentStatus;
  patientName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Para quien tenga algo más que cerrar (el panel de la cita).
  onCancelled?: () => void;
}) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function handleOpenChange(next: boolean) {
    setError("");
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Cancelar esta cita?</DialogTitle>
          <DialogDescription>
            La cita pasa a estado &quot;Cancelada&quot; y libera el hueco en la
            agenda, pero sigue apareciendo en el historial.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={pending}
          >
            Volver
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              setError("");
              startTransition(async () => {
                const result = await cancelAppointmentInPlaceAction(id);
                if (result.error) {
                  setError(result.error);
                  return;
                }
                handleOpenChange(false);
                onCancelled?.();
                if (status && status !== "cancelled") {
                  toastAppointmentCancelled({
                    appointmentId: id,
                    previous: status,
                    patientName,
                  });
                }
              });
            }}
          >
            {pending ? "Cancelando..." : "Confirmar cancelación"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// «Cancelar cita» en la ficha de la cita: el mismo diálogo y el mismo aviso
// con «Deshacer» que en Inicio y la Agenda.
export function CancelAppointmentButton({
  id,
  status,
  patientName,
}: {
  id: string;
  status: AppointmentStatus;
  patientName?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="destructive"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Cancelar cita
      </Button>
      <CancelAppointmentModal
        id={id}
        status={status}
        patientName={patientName}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
