"use client";

import { useId, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BookingForm } from "@/components/appointments/booking-form";
import { TypeDuration } from "@/components/appointments/type-duration";
import { NativeSelect } from "@/components/ui/native-select";
import type { Booking } from "@/lib/booking";
import type { AppointmentType } from "@/lib/types";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";

// Lo que falta por elegir cuando la hora se ha pulsado en la Agenda por horas
// o en Inicio: el tipo de cita y cuánto dura.
export interface SlotChoices {
  appointmentTypes: AppointmentType[];
  durationOptions: number[];
  // La cita de esos minutos y ese tipo en ese hueco; null si no cabe.
  bookingFor: (minutes: number, type?: AppointmentType) => Booking | null;
}

// Al pulsar una hora solo falta el paciente y, si no se ha elegido antes, el
// tipo y la duración.
export function BookSlotDialog({
  booking: initialBooking,
  choices,
  onClose,
  onCreated,
}: {
  booking: Booking;
  choices?: SlotChoices;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const dirtyRef = useRef(false);
  const [booking, setBooking] = useState(initialBooking);

  function close() {
    whenDiscardConfirmed(dirtyRef.current, onClose);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        // Con la hora ya puesta, lo primero es el profesional, si hay varios
        // libres, o el paciente; el tipo y la duración quedan justo encima.
        onOpenAutoFocus={(event) => {
          const first =
            (booking.practitioners &&
              !booking.practitionerId &&
              document.getElementById("practitionerId")) ||
            document.getElementById("patientSearch");
          if (!first) return;
          event.preventDefault();
          first.focus();
        }}
        className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>Nueva cita</DialogTitle>
        </DialogHeader>
        {choices && (
          <SlotChoiceFields
            booking={booking}
            choices={choices}
            defaultMinutes={initialBooking.durationMinutes}
            onChange={setBooking}
          />
        )}
        <BookingForm
          booking={booking}
          backLabel="Cancelar"
          onBack={close}
          onDirtyChange={(dirty) => {
            dirtyRef.current = dirty;
          }}
          onSuccess={() => {
            onClose();
            onCreated?.();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function SlotChoiceFields({
  booking,
  choices: { appointmentTypes, durationOptions, bookingFor },
  defaultMinutes,
  onChange,
}: {
  booking: Booking;
  choices: SlotChoices;
  // Con la que se abrió: la que vuelve al quitar el tipo.
  defaultMinutes: number;
  onChange: (booking: Booking) => void;
}) {
  const id = useId();
  const type = appointmentTypes.find((t) => t.id === booking.appointmentTypeId);
  // Con su duración si cabe; si no, con la que hay.
  const withType = (chosen?: AppointmentType) =>
    bookingFor(chosen?.durationMinutes ?? defaultMinutes, chosen) ??
    bookingFor(booking.durationMinutes, chosen);
  const minutes = [
    ...new Set([...durationOptions, booking.durationMinutes]),
  ].sort((a, b) => a - b);
  // La cita con lo que dura su tipo; null si no cabe en este hueco.
  const ownDuration = type && bookingFor(type.durationMinutes, type);
  const durationSelect = (
    <div className="grid min-w-32 gap-2">
      <label htmlFor={`${id}-duration`} className="text-sm font-medium">
        Duración
      </label>
      <NativeSelect
        id={`${id}-duration`}
        value={booking.durationMinutes}
        onChange={(e) => {
          const next = bookingFor(Number(e.target.value), type);
          if (next) onChange(next);
        }}
      >
        {minutes.map((option) => {
          const fits =
            option === booking.durationMinutes || !!bookingFor(option, type);
          return (
            <option key={option} value={option} disabled={!fits}>
              {option} min{fits ? "" : " (no cabe)"}
            </option>
          );
        })}
      </NativeSelect>
    </div>
  );
  return (
    <div className="flex flex-wrap items-end gap-3 px-1">
      {appointmentTypes.length > 0 && (
        <div className="grid min-w-40 flex-1 gap-2">
          <label htmlFor={`${id}-type`} className="text-sm font-medium">
            Tipo de cita
          </label>
          <NativeSelect
            id={`${id}-type`}
            value={type?.id ?? ""}
            onChange={(e) => {
              const next = withType(
                appointmentTypes.find((t) => t.id === e.target.value),
              );
              if (next) onChange(next);
            }}
          >
            <option value="">Sin tipo</option>
            {/* Solo los que atiende alguien que está libre a esa hora. */}
            {appointmentTypes
              .filter((t) => t.id === type?.id || withType(t))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.durationMinutes} min
                </option>
              ))}
          </NativeSelect>
        </div>
      )}
      {type ? (
        <div className="flex min-h-10 items-center">
          <TypeDuration
            key={type.id}
            type={type}
            minutes={booking.durationMinutes}
            fits={!!ownDuration}
            onReset={() => ownDuration && onChange(ownDuration)}
          >
            {durationSelect}
          </TypeDuration>
        </div>
      ) : (
        durationSelect
      )}
    </div>
  );
}
