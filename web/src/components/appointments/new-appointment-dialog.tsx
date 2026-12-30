"use client";

import { useEffect, useRef, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { BookingForm } from "@/components/appointments/booking-form";
import { SlotPicker } from "@/components/appointments/slot-picker";
import { useBookingMonth } from "@/components/appointments/use-booking-month";
import {
  bookingCalendarIds,
  firstDayWithSlots,
  groupByClinicDay,
  hasPractitionerChoice,
  monthDaysFrom,
  nextMonthKey,
  type Booking,
} from "@/lib/booking";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import { reviewAppointmentType } from "@/lib/review-appointment-type";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";
import { cn } from "@/lib/utils";

interface NewAppointmentDialogProps {
  practitioners?: PractitionerOption[] | null;
  // El día con el que se abre; sin él, hoy.
  defaultDate?: string;
  // Desde su ficha: ya se sabe para quién es.
  patient?: { id: string; name: string };
  // Las citas en pantalla se refrescan solas (revalidatePath); esto es para lo
  // demás, como vaciar el buscador desde el que se ha dado.
  onCreated?: () => void;
  // Texto del botón; por defecto «Nueva cita» (tras firmar una consulta:
  // «Dar la próxima cita»).
  triggerLabel?: string;
  triggerVariant?: "default" | "outline";
  // Donde el botón se repite (los resultados de un buscador): para quién es.
  triggerAriaLabel?: string;
  // Tras firmar: quién ha visto al paciente. Sale ya elegido, con el tipo
  // «Revisión» si la clínica tiene uno que atienda; todo se puede cambiar.
  suggestReviewWith?: string | null;
}

// El botón «Nueva cita» fuera de la Agenda. Sigue sus mismos pasos: primero
// profesional, día y hora, con las mismas tres columnas, y después el
// paciente.
export function NewAppointmentDialog({
  onCreated,
  triggerLabel = "Nueva cita",
  triggerVariant,
  triggerAriaLabel,
  ...props
}: NewAppointmentDialogProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"slot" | "patient">("slot");
  const dirtyRef = useRef(false);

  function handleOpenChange(next: boolean) {
    whenDiscardConfirmed(!next && dirtyRef.current, () => {
      dirtyRef.current = false;
      setStep("slot");
      setOpen(next);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} aria-label={triggerAriaLabel}>
          <PlusIcon data-icon="inline-start" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        // Al título: mientras cargan los huecos lo único enfocable era
        // «Cerrar».
        initialFocus="title"
        className={cn(
          "flex max-h-[90vh] flex-col overflow-hidden",
          step === "slot"
            ? "sm:max-w-[min(64rem,calc(100%-2rem))]"
            : "sm:max-w-3xl",
        )}
      >
        <DialogHeader>
          <DialogTitle>Nueva cita</DialogTitle>
          <DialogDescription>
            {step === "slot"
              ? hasPractitionerChoice(props.practitioners)
                ? "Paso 1 de 2 · Elige profesional, día y hora"
                : "Paso 1 de 2 · Elige día y hora"
              : props.patient
                ? "Paso 2 de 2 · Revisa y confirma"
                : "Paso 2 de 2 · Busca al paciente o créalo"}
          </DialogDescription>
        </DialogHeader>
        <Steps
          {...props}
          step={step}
          onStepChange={setStep}
          onDirtyChange={(dirty) => {
            dirtyRef.current = dirty;
          }}
          onSuccess={() => {
            dirtyRef.current = false;
            setOpen(false);
            setStep("slot");
            onCreated?.();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

// Aparte del diálogo para que cada vez que se abra empiece de cero.
function Steps({
  practitioners,
  defaultDate,
  patient,
  suggestReviewWith,
  step,
  onStepChange,
  onDirtyChange,
  onSuccess,
}: Omit<
  NewAppointmentDialogProps,
  "onCreated" | "triggerLabel" | "triggerVariant" | "triggerAriaLabel"
> & {
  step: "slot" | "patient";
  onStepChange: (step: "slot" | "patient") => void;
  onDirtyChange: (dirty: boolean) => void;
  onSuccess: () => void;
}) {
  const todayKey = clinicDateInputValue(new Date().toISOString());
  const [activeKey, setActiveKey] = useState(defaultDate ?? todayKey);
  const [practitionerId, setPractitionerId] = useState(
    practitioners?.find((p) => p.id === suggestReviewWith)?.id,
  );
  // null: la que la clínica tenga configurada.
  const [duration, setDuration] = useState<number | null>(null);
  // null: sin tocar, el propuesto. «Sin tipo» es "".
  const [chosenTypeId, setChosenTypeId] = useState<string | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);
  const monthKey = activeKey.slice(0, 7);
  const [year, month] = monthKey.split("-").map(Number); // month is 1-12
  const { data, ready, status, reload } = useBookingMonth(monthKey);

  const suggestedType =
    suggestReviewWith !== undefined && data
      ? reviewAppointmentType(data.appointmentTypes, suggestReviewWith)
      : undefined;
  const appointmentTypeId = chosenTypeId ?? suggestedType?.id ?? "";
  const slotDuration =
    duration ??
    (chosenTypeId === null ? suggestedType?.durationMinutes : undefined) ??
    data?.defaultDurationMinutes;

  // Si hoy ya no queda ninguna hora (jornada terminada o todo dado), abre en
  // el siguiente día que sí tiene: a última hora lo normal es dar cita para
  // otro día, y hoy solo enseñaba «No quedan huecos». Solo al abrir en hoy y
  // hasta que se elija día o profesional; si en lo que queda de mes no hay
  // nada, mira el mes siguiente y, si tampoco, se queda en hoy.
  const seekingRef = useRef(activeKey === todayKey);
  const [skippedToday, setSkippedToday] = useState(false);
  const stopSeeking = () => {
    seekingRef.current = false;
    setSkippedToday(false);
  };
  useEffect(() => {
    if (!seekingRef.current || !ready || !data || !slotDuration) return;
    const found = firstDayWithSlots(
      monthDaysFrom(monthKey, todayKey),
      {
        byDay: groupByClinicDay(
          practitionerId
            ? data.appointments.filter(
                (a) => a.practitionerId === practitionerId,
              )
            : data.appointments,
        ),
        schedule: data.schedule,
        practitionerIds: bookingCalendarIds(
          practitioners,
          practitionerId,
          data.appointmentTypes?.find((t) => t.id === appointmentTypeId),
        ),
      },
      slotDuration,
    );
    if (found) {
      seekingRef.current = false;
      if (found.dateKey !== todayKey) {
        setActiveKey(found.dateKey);
        setSkippedToday(true);
      }
    } else if (monthKey === todayKey.slice(0, 7)) {
      setActiveKey(`${nextMonthKey(monthKey)}-01`);
    } else {
      seekingRef.current = false;
      setActiveKey(todayKey);
    }
  }, [
    ready,
    data,
    monthKey,
    todayKey,
    practitioners,
    practitionerId,
    appointmentTypeId,
    slotDuration,
  ]);

  const slotRef = useRef<HTMLDivElement>(null);
  const patientRef = useRef<HTMLDivElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    if (step === "slot") {
      slotRef.current?.focus();
    } else {
      patientRef.current
        ?.querySelector<HTMLElement>(
          "input:not([type=hidden]), select, textarea",
        )
        ?.focus();
    }
  }, [step]);

  return (
    <>
      {skippedToday && step === "slot" && (
        <p role="status" className="text-sm text-muted-foreground">
          Hoy ya no quedan horas libres. Se muestra el siguiente día con hueco.
        </p>
      )}
      <div
        ref={slotRef}
        tabIndex={-1}
        hidden={step !== "slot"}
        className="min-h-0 overflow-y-auto rounded-xl border outline-none"
      >
        {data ? (
          <SlotPicker
            year={year}
            month={month - 1}
            appointments={ready ? data.appointments : []}
            schedule={data.schedule}
            practitioners={practitioners}
            practitionerId={practitionerId}
            duration={slotDuration ?? data.defaultDurationMinutes}
            onDurationChange={setDuration}
            durationOptions={data.durationOptions}
            defaultDuration={data.defaultDurationMinutes}
            appointmentTypes={data.appointmentTypes}
            appointmentTypeId={appointmentTypeId}
            onAppointmentTypeChange={setChosenTypeId}
            todayKey={todayKey}
            activeKey={activeKey}
            onSelectDay={(dateKey) => {
              stopSeeking();
              setActiveKey(dateKey);
            }}
            navigate={(dateKey, id) => ({
              onClick: () => {
                stopSeeking();
                setActiveKey(dateKey);
                setPractitionerId(id);
              },
            })}
            onPick={(picked) => {
              setBooking(picked);
              onStepChange("patient");
            }}
            hoursStatus={status}
          />
        ) : (
          <div className="flex min-h-80 items-center justify-center p-4 text-sm text-muted-foreground">
            {status}
          </div>
        )}
      </div>

      {/* Sigue montado al volver al paso 1: cambiar de hora no borra lo que ya
          se haya escrito del paciente. */}
      {booking && (
        <div
          ref={patientRef}
          hidden={step !== "patient"}
          className="flex min-h-0 flex-1 flex-col"
        >
          <BookingForm
            booking={booking}
            patient={patient}
            backLabel="Volver"
            onBack={() => {
              // Si la hora se acababa de ocupar, que ya no salga libre.
              reload();
              onStepChange("slot");
            }}
            onDirtyChange={onDirtyChange}
            onSuccess={onSuccess}
          />
        </div>
      )}
    </>
  );
}
