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
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  cancelAppointmentAction,
  cancelAppointmentInPlaceAction,
} from "@/lib/actions/appointments";

// Cancelar sin salir de la pantalla: si falla, el error se ve aquí y el
// diálogo sigue abierto.
export function CancelAppointmentModal({
  id,
  open,
  onOpenChange,
}: {
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
                if (result.error) setError(result.error);
                else handleOpenChange(false);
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

export function CancelAppointmentButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive">Cancelar cita</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Cancelar esta cita?</DialogTitle>
          <DialogDescription>
            La cita pasa a estado &quot;Cancelada&quot; y libera el hueco en la
            agenda, pero sigue apareciendo en el historial.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Volver
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => startTransition(() => cancelAppointmentAction(id))}
          >
            {pending ? "Cancelando..." : "Confirmar cancelación"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
