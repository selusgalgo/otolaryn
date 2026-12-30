"use client";

import { useState, useTransition } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowActions } from "@/components/ui/row-actions";
import { deleteAppointmentAction } from "@/lib/actions/appointments";

// admin/recepcion only (el backend ya devuelve 403 a cualquier otro rol —
// ver AppointmentsController.remove). Distinto de CancelAppointmentButton:
// esto quita la cita de la agenda de verdad, no la deja como "Cancelada"
// en el histórico. Por eso va dentro del menú «⋯» y no como otro botón rojo
// al lado de «Cancelar cita»: se confundían, y esta no tiene vuelta atrás.
export function DeleteAppointmentMenu({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <RowActions
        overflowLabel="Más acciones para esta cita"
        actions={[
          {
            id: "delete",
            label: "Eliminar cita",
            icon: <TrashIcon />,
            onSelect: () => setOpen(true),
            destructive: true,
            overflowOnly: true,
          },
        ]}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Eliminar esta cita?</DialogTitle>
            <DialogDescription>
              Desaparece de la agenda. A diferencia de cancelar, no queda
              visible en el historial — para una cita que sí llegó a existir
              mejor cancelarla.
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
              onClick={() => startTransition(() => deleteAppointmentAction(id))}
            >
              {pending ? "Eliminando..." : "Confirmar eliminación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
