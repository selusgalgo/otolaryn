"use client";

import { useRef, useState } from "react";
import { PencilIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AppointmentForm } from "@/components/appointments/appointment-form";
import { updateAppointmentAction } from "@/lib/actions/appointments";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AgendaAppointment, AppointmentType } from "@/lib/types";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";

interface EditAppointmentProps {
  appointment: AgendaAppointment;
  patientName?: string;
  practitioners?: PractitionerOption[] | null;
  durationOptions: number[];
  appointmentTypes?: AppointmentType[];
}

// El diálogo solo, para quien lo abre desde un menú o una lista. Con cambios
// sin guardar pregunta antes de cerrarse.
export function EditAppointmentModal({
  open,
  onOpenChange,
  appointment,
  patientName,
  startWithSlots,
  ...options
}: EditAppointmentProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Abre directamente los huecos libres.
  startWithSlots?: boolean;
}) {
  const dirtyRef = useRef(false);

  function close() {
    dirtyRef.current = false;
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else whenDiscardConfirmed(dirtyRef.current, close);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar cita</DialogTitle>
        </DialogHeader>
        <AppointmentForm
          action={updateAppointmentAction.bind(null, appointment.id)}
          initialValues={appointment}
          submitLabel="Guardar cambios"
          showStatus
          startWithSlots={startWithSlots}
          confirmationPatientName={patientName}
          onDirtyChange={(dirty) => {
            dirtyRef.current = dirty;
          }}
          onSuccess={close}
          {...options}
        />
      </DialogContent>
    </Dialog>
  );
}

export function EditAppointmentDialog(props: EditAppointmentProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <PencilIcon data-icon="inline-start" />
        Editar
      </Button>
      <EditAppointmentModal {...props} open={open} onOpenChange={setOpen} />
    </>
  );
}
