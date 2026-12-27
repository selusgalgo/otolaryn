"use client";

import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  DocumentDuplicateIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { ScheduleFormState } from "@/lib/actions/settings";
import type { DaySchedule, TimeSlot } from "@/lib/types";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { WEEKDAY_LABELS, weekdaysLabel } from "@/lib/schedule-summary";
import { useSavedFormGuard } from "@/lib/unsaved-changes";
import { cn } from "@/lib/utils";

const DEFAULT_SLOT: TimeSlot = { startTime: "09:00", endTime: "18:00" };

interface ScheduleFormProps {
  action: (
    prevState: ScheduleFormState,
    formData: FormData,
  ) => Promise<ScheduleFormState>;
  initialDays: DaySchedule[];
  // Para el horario propio de un profesional, que tiene que caber en el de la
  // clínica: de ahí salen los tramos al marcar un día y qué días no se pueden.
  clinicDays?: DaySchedule[];
  onSuccess?: () => void;
  // Dentro de un diálogo: para preguntar antes de cerrarlo con cambios.
  onDirtyChange?: (dirty: boolean) => void;
  // «Guardar turno» en un turno por fechas.
  submitLabel?: string;
  // En el asistente de configuración: sus botones en lugar de «Guardar».
  renderFooter?: (pending: boolean) => ReactNode;
  // Campos que van antes de la semana, en el mismo formulario (las fechas de
  // un turno por fechas).
  children?: ReactNode;
}

const initialState: ScheduleFormState = {};

export function ScheduleForm({
  action,
  initialDays,
  clinicDays,
  onSuccess,
  onDirtyChange,
  submitLabel = "Guardar horario",
  renderFooter,
  children,
}: ScheduleFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const guard = useSavedFormGuard(state.success ? state : null, onDirtyChange);
  const [days, setDays] = useState(initialDays);
  // Lo que se dice tras copiar un día, hasta que se cambia algo más.
  const [copied, setCopied] = useState<{
    days: DaySchedule[];
    message: string;
  } | null>(null);
  // En Configuración puede haber dos a la vez: el de la clínica y, en un
  // diálogo, el de un profesional.
  const id = useId();
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);
  useEffect(() => {
    if (state.success) onSuccessRef.current?.();
  }, [state]);

  function clinicSlots(weekday: number): TimeSlot[] | undefined {
    return clinicDays?.find((day) => day.weekday === weekday)?.slots;
  }

  function toggleDay(index: number, open: boolean) {
    setDays((prev) =>
      prev.map((day, i) =>
        i === index
          ? {
              ...day,
              slots: open ? (clinicSlots(day.weekday) ?? [DEFAULT_SLOT]) : [],
            }
          : day,
      ),
    );
  }

  function addSlot(index: number) {
    setDays((prev) =>
      prev.map((day, i) =>
        i === index ? { ...day, slots: [...day.slots, DEFAULT_SLOT] } : day,
      ),
    );
  }

  function removeSlot(dayIndex: number, slotIndex: number) {
    setDays((prev) =>
      prev.map((day, i) =>
        i === dayIndex
          ? { ...day, slots: day.slots.filter((_, s) => s !== slotIndex) }
          : day,
      ),
    );
  }

  function updateSlot(
    dayIndex: number,
    slotIndex: number,
    field: keyof TimeSlot,
    value: string,
  ) {
    setDays((prev) =>
      prev.map((day, i) =>
        i === dayIndex
          ? {
              ...day,
              slots: day.slots.map((slot, s) =>
                s === slotIndex ? { ...slot, [field]: value } : slot,
              ),
            }
          : day,
      ),
    );
  }

  // Casi todas las semanas se repiten: se rellena el primer día marcado y se
  // copia. Un día sin marcar no se abre por copiar.
  const openDays = days.filter((day) => day.slots.length > 0);
  const copyFrom = openDays.length > 1 ? openDays[0].weekday : undefined;

  function copyToOpenDays() {
    const [source, ...targets] = openDays;
    const next = days.map((day) =>
      targets.includes(day) ? { ...day, slots: source.slots } : day,
    );
    setDays(next);
    setCopied({
      days: next,
      message: `Copiado a ${weekdaysLabel(targets.map((day) => day.weekday))}.`,
    });
  }

  return (
    <form
      {...guard.formProps}
      onSubmit={keepValuesOnSubmit(formAction)}
      className={cn("grid gap-4", !renderFooter && "max-w-2xl")}
    >
      {children}
      <div className="divide-y">
        {days.map((day, dayIndex) => {
          const open = day.slots.length > 0;
          const clinicClosed = clinicSlots(day.weekday)?.length === 0;
          const dayName = WEEKDAY_LABELS[day.weekday];
          return (
            <div
              key={day.weekday}
              className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:gap-4"
            >
              {/* Día a la izquierda, tramos a la derecha desde sm — en
                  móvil (donde ambos no caben en una fila) se apilan, día
                  arriba y tramos debajo, que es como funcionaba siempre. */}
              <div className="flex shrink-0 items-center gap-2 sm:w-36 sm:pt-2">
                <Checkbox
                  id={`${id}-day-${day.weekday}`}
                  checked={open}
                  onCheckedChange={(checked) =>
                    toggleDay(dayIndex, checked === true)
                  }
                  disabled={pending || (clinicClosed && !open)}
                />
                <Label
                  htmlFor={`${id}-day-${day.weekday}`}
                  className="font-normal"
                >
                  {dayName}
                </Label>
              </div>
              {open ? (
                <div className="ml-6 space-y-2 sm:ml-0 sm:flex-1">
                  {day.slots.map((slot, slotIndex) => (
                    <div key={slotIndex} className="flex items-center gap-2">
                      <input
                        type="time"
                        aria-label={`${dayName}, desde`}
                        value={slot.startTime}
                        onChange={(e) =>
                          updateSlot(
                            dayIndex,
                            slotIndex,
                            "startTime",
                            e.target.value,
                          )
                        }
                        disabled={pending}
                        className="h-9 rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
                      />
                      <span className="text-sm text-muted-foreground">a</span>
                      <input
                        type="time"
                        aria-label={`${dayName}, hasta`}
                        value={slot.endTime}
                        onChange={(e) =>
                          updateSlot(
                            dayIndex,
                            slotIndex,
                            "endTime",
                            e.target.value,
                          )
                        }
                        disabled={pending}
                        className="h-9 rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
                      />
                      <button
                        type="button"
                        onClick={() => removeSlot(dayIndex, slotIndex)}
                        disabled={pending}
                        aria-label="Quitar tramo"
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
                      >
                        <XMarkIcon className="size-4" />
                      </button>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button
                      type="button"
                      onClick={() => addSlot(dayIndex)}
                      disabled={pending}
                      className="flex items-center gap-1 text-sm text-primary hover:underline disabled:opacity-50"
                    >
                      <PlusIcon className="size-4" />
                      Añadir tramo
                    </button>
                    {day.weekday === copyFrom && (
                      <>
                        <button
                          type="button"
                          onClick={copyToOpenDays}
                          disabled={pending}
                          className="flex items-center gap-1 text-sm text-primary hover:underline disabled:opacity-50"
                        >
                          <DocumentDuplicateIcon className="size-4" />
                          Copiar a los demás días marcados
                        </button>
                        <span
                          role="status"
                          className="text-sm text-muted-foreground"
                        >
                          {copied?.days === days && copied.message}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <p className="ml-6 text-sm text-muted-foreground sm:ml-0 sm:flex-1 sm:pt-2">
                  {!clinicDays
                    ? "Cerrado"
                    : clinicClosed
                      ? "La clínica no abre"
                      : "No pasa consulta"}
                </p>
              )}
              {/* The Server Action reads this, not the Checkbox/inputs above
                  directly — same "state mirrored into a hidden input" pattern
                  as the rest of this form, needed because a variable number
                  of tramos per day doesn't map to fixed field names. */}
              <input
                type="hidden"
                name={`day${day.weekday}`}
                value={JSON.stringify(day.slots)}
              />
            </div>
          );
        })}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.success && !renderFooter && (
        <p className="text-sm text-success">Horario guardado.</p>
      )}
      {renderFooter ? (
        renderFooter(pending)
      ) : (
        <Button type="submit" disabled={pending} className="w-fit">
          {pending ? "Guardando..." : submitLabel}
        </Button>
      )}
    </form>
  );
}
