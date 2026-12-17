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
import {
  getBookingMonthAction,
  type BookingMonth,
} from "@/lib/actions/appointments";
import type { Booking } from "@/lib/booking";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved-changes";
import { cn } from "@/lib/utils";

interface NewAppointmentDialogProps {
  practitioners?: PractitionerOption[] | null;
  // El día con el que se abre; sin él, hoy.
  defaultDate?: string;
  // Desde su ficha: ya se sabe para quién es.
  patient?: { id: string; name: string };
  // Para quien guarda las citas en su propio estado (el calendario de Inicio),
  // al que revalidatePath no llega.
  onCreated?: () => void;
  // Texto del botón; por defecto «Nueva cita» (tras firmar una consulta:
  // «Dar la próxima cita»).
  triggerLabel?: string;
}

// El botón «Nueva cita» fuera de la Agenda. Sigue sus mismos pasos: primero
// profesional, día y hora, con las mismas tres columnas, y después el
// paciente.
export function NewAppointmentDialog({
  onCreated,
  triggerLabel = "Nueva cita",
  ...props
}: NewAppointmentDialogProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"slot" | "patient">("slot");
  const dirtyRef = useRef(false);

  function handleOpenChange(next: boolean) {
    if (!next && !confirmDiscardUnsavedChanges(dirtyRef.current)) return;
    dirtyRef.current = false;
    setStep("slot");
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon data-icon="inline-start" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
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
              ? "Paso 1 de 2 · Elige profesional, día y hora"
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
  step,
  onStepChange,
  onDirtyChange,
  onSuccess,
}: Omit<NewAppointmentDialogProps, "onCreated"> & {
  step: "slot" | "patient";
  onStepChange: (step: "slot" | "patient") => void;
  onDirtyChange: (dirty: boolean) => void;
  onSuccess: () => void;
}) {
  const todayKey = clinicDateInputValue(new Date().toISOString());
  const [activeKey, setActiveKey] = useState(defaultDate ?? todayKey);
  const [practitionerId, setPractitionerId] = useState<string>();
  // null: la que la clínica tenga configurada.
  const [duration, setDuration] = useState<number | null>(null);
  const [appointmentTypeId, setAppointmentTypeId] = useState("");
  const [booking, setBooking] = useState<Booking | null>(null);
  const monthKey = activeKey.slice(0, 7);
  const [year, month] = monthKey.split("-").map(Number); // month is 1-12
  const { data, ready, failed, reload } = useBookingMonth(monthKey);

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

  const status = failed ? (
    <div className="space-y-2">
      <p role="alert">No se han podido cargar las horas libres.</p>
      <Button type="button" variant="outline" size="sm" onClick={reload}>
        Reintentar
      </Button>
    </div>
  ) : ready ? undefined : (
    <p role="status">Buscando horas libres…</p>
  );

  return (
    <>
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
            duration={duration ?? data.defaultDurationMinutes}
            onDurationChange={setDuration}
            durationOptions={data.durationOptions}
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

// Las citas del mes visible. Mientras llegan las de otro mes se conserva lo
// demás (horario y duraciones), pero `ready` es false: sin ellas todas las horas
// parecerían libres.
function useBookingMonth(monthKey: string) {
  const [loaded, setLoaded] = useState<{
    monthKey: string;
    attempt: number;
    data: BookingMonth;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    const [year, month] = monthKey.split("-").map(Number);
    getBookingMonthAction(year, month - 1).then(
      (data) => {
        if (!cancelled) setLoaded({ monthKey, attempt, data });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [monthKey, attempt]);

  return {
    data: loaded?.data,
    ready: loaded?.monthKey === monthKey && loaded.attempt === attempt,
    failed,
    reload: () => setAttempt((current) => current + 1),
  };
}
