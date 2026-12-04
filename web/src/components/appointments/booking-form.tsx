"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { AppointmentForm } from "@/components/appointments/appointment-form";
import { PatientPicker } from "@/components/appointments/patient-picker";
import {
  createAppointmentAction,
  createAppointmentFromAgendaAction,
} from "@/lib/actions/appointments";
import type { Booking } from "@/lib/booking";

// El segundo paso de dar una cita: con la hora ya elegida, quién es el
// paciente (se busca o se crea). Desde una ficha ya se sabe, y solo queda
// confirmar.
export function BookingForm({
  booking,
  patient,
  onBack,
  backLabel,
  onDirtyChange,
  onSuccess,
}: {
  booking: Booking;
  patient?: { id: string; name: string };
  onBack: () => void;
  backLabel: string;
  onDirtyChange: (dirty: boolean) => void;
  onSuccess: () => void;
}) {
  return (
    <AppointmentForm
      action={
        patient
          ? createAppointmentAction.bind(null, patient.id)
          : createAppointmentFromAgendaAction
      }
      booking={booking}
      confirmationPatientName={patient?.name}
      submitLabel="Crear cita"
      submitIcon={<PlusIcon data-icon="inline-start" />}
      onCancel={onBack}
      cancelLabel={backLabel}
      onDirtyChange={onDirtyChange}
      onSuccess={onSuccess}
    >
      {!patient && <PatientPicker />}
    </AppointmentForm>
  );
}
