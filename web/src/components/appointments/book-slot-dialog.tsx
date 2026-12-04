"use client";

import { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BookingForm } from "@/components/appointments/booking-form";
import type { Booking } from "@/lib/booking";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved-changes";

// La Agenda ya enseña las tres columnas: al pulsar una hora solo falta el
// paciente.
export function BookSlotDialog({
  booking,
  onClose,
}: {
  booking: Booking;
  onClose: () => void;
}) {
  const dirtyRef = useRef(false);

  function close() {
    if (confirmDiscardUnsavedChanges(dirtyRef.current)) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Nueva cita</DialogTitle>
        </DialogHeader>
        <BookingForm
          booking={booking}
          backLabel="Cancelar"
          onBack={close}
          onDirtyChange={(dirty) => {
            dirtyRef.current = dirty;
          }}
          onSuccess={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
