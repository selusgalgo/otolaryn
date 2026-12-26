"use client";

import { useRef, useState } from "react";
import { PencilIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AppointmentForm } from "@/components/appointments/appointment-form";
import { updateAppointmentAction } from "@/lib/actions/appointments";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, AppointmentType } from "@/lib/types";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";

export function EditAppointmentDialog({
  appointment,
  patientName,
  practitioners,
  durationOptions,
  appointmentTypes,
}: {
  appointment: Appointment;
  patientName?: string;
  practitioners?: PractitionerOption[] | null;
  durationOptions: number[];
  appointmentTypes?: AppointmentType[];
}) {
  const [open, setOpen] = useState(false);
  const dirtyRef = useRef(false);
  const boundAction = updateAppointmentAction.bind(null, appointment.id);

  function handleOpenChange(next: boolean) {
    if (next) {
      setOpen(true);
      return;
    }
    whenDiscardConfirmed(dirtyRef.current, () => {
      dirtyRef.current = false;
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <PencilIcon data-icon="inline-start" />
          Editar
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar cita</DialogTitle>
        </DialogHeader>
        <AppointmentForm
          action={boundAction}
          initialValues={appointment}
          submitLabel="Guardar cambios"
          showStatus
          practitioners={practitioners}
          durationOptions={durationOptions}
          appointmentTypes={appointmentTypes}
          confirmationPatientName={patientName}
          onDirtyChange={(dirty) => {
            dirtyRef.current = dirty;
          }}
          onSuccess={() => {
            dirtyRef.current = false;
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
