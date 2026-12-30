"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SlotPicker } from "@/components/appointments/slot-picker";
import { useBookingMonth } from "@/components/appointments/use-booking-month";
import type { Booking } from "@/lib/booking";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";

interface ChooseSlotProps {
  // La cita que se cambia: su propio hueco cuenta como libre.
  appointmentId: string;
  practitioners?: PractitionerOption[] | null;
  // Lo que lleva puesto el formulario al abrirlo.
  date: string;
  practitionerId?: string;
  duration: number;
  appointmentTypeId?: string;
  onPick: (booking: Booking) => void;
}

// Al cambiar una cita, los mismos días y horas libres que en «Nueva cita», en
// vez de probar fechas a ciegas. Solo rellena el formulario: no guarda nada.
export function ChooseSlotDialog({
  open,
  onOpenChange,
  returnFocus,
  ...props
}: ChooseSlotProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Lleva el cursor de vuelta al formulario al cerrarse.
  returnFocus: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        initialFocus="title"
        className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-[min(64rem,calc(100%-2rem))]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Elegir otro hueco</DialogTitle>
          <DialogDescription>
            Al elegir una hora vuelves a la cita. No cambia hasta que la
            guardes.
          </DialogDescription>
        </DialogHeader>
        <ChooseSlot {...props} />
      </DialogContent>
    </Dialog>
  );
}

// Aparte del diálogo para que cada vez que se abra parta del formulario.
function ChooseSlot({
  appointmentId,
  practitioners,
  date,
  practitionerId: initialPractitionerId,
  duration: initialDuration,
  appointmentTypeId: initialTypeId = "",
  onPick,
}: ChooseSlotProps) {
  const todayKey = clinicDateInputValue(new Date().toISOString());
  const [activeKey, setActiveKey] = useState(date || todayKey);
  // Quien ya no pasa consulta no está en la lista: se empieza con todos.
  const [practitionerId, setPractitionerId] = useState(
    practitioners?.find((p) => p.id === initialPractitionerId)?.id,
  );
  const [duration, setDuration] = useState(initialDuration);
  const [appointmentTypeId, setAppointmentTypeId] = useState(initialTypeId);
  const monthKey = activeKey.slice(0, 7);
  const [year, month] = monthKey.split("-").map(Number); // month is 1-12
  const { data, ready, status } = useBookingMonth(monthKey);

  return (
    <div className="min-h-0 overflow-y-auto rounded-xl border">
      {data ? (
        <SlotPicker
          year={year}
          month={month - 1}
          appointments={
            ready
              ? data.appointments.filter(({ id }) => id !== appointmentId)
              : []
          }
          schedule={data.schedule}
          practitioners={practitioners}
          practitionerId={practitionerId}
          duration={duration}
          onDurationChange={setDuration}
          durationOptions={data.durationOptions}
          defaultDuration={data.defaultDurationMinutes}
          appointmentTypes={data.appointmentTypes}
          appointmentTypeId={appointmentTypeId}
          onAppointmentTypeChange={setAppointmentTypeId}
          todayKey={todayKey}
          activeKey={activeKey}
          onSelectDay={setActiveKey}
          navigate={(dateKey, id) => ({
            onClick: () => {
              setActiveKey(dateKey);
              setPractitionerId(id);
            },
          })}
          onPick={onPick}
          hoursStatus={status}
        />
      ) : (
        <div className="flex min-h-80 items-center justify-center p-4 text-sm text-muted-foreground">
          {status}
        </div>
      )}
    </div>
  );
}
