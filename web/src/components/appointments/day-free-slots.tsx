"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseDateKey } from "@/lib/calendar-grid";

export interface FreeSlot {
  time: string;
  // Profesionales libres a esa hora; null cuando la agenda es de uno solo.
  practitionerIds: string[] | null;
}

// Para una hora que no cae en la lista (las 10:10 con citas de 30 min).
function OtherTime({
  checkTime,
  onPick,
}: {
  checkTime: (time: string) => FreeSlot | string;
  onPick: (slot: FreeSlot) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  if (!open) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-full"
        onClick={() => setOpen(true)}
      >
        Otra hora
      </Button>
    );
  }

  return (
    <form
      noValidate
      className="space-y-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const time = String(new FormData(event.currentTarget).get("otherTime"));
        const result = time ? checkTime(time) : "Indica la hora.";
        if (typeof result === "string") {
          setError(result);
        } else {
          setError("");
          onPick(result);
        }
      }}
    >
      <div className="flex gap-2">
        <Input
          autoFocus
          type="time"
          name="otherTime"
          aria-label="Otra hora"
          aria-invalid={!!error}
          aria-describedby={error ? "otherTime-error" : undefined}
          onChange={() => setError("")}
        />
        <Button type="submit" variant="outline">
          Elegir
        </Button>
      </div>
      {error && (
        <p
          id="otherTime-error"
          role="alert"
          className="text-xs text-destructive"
        >
          {error}
        </p>
      )}
    </form>
  );
}

// Columna derecha de SlotPicker: las horas a las que se puede dar una cita el
// día activo. Al pulsar una queda todo decidido menos el paciente.
export function DayFreeSlots({
  dateKey,
  slots,
  emptyMessage,
  durationMinutes,
  onPick,
  checkTime,
  status,
}: {
  dateKey: string;
  slots: FreeSlot[];
  // Por qué no hay ninguna hora que ofrecer.
  emptyMessage: string;
  durationMinutes: number;
  onPick: (slot: FreeSlot) => void;
  // Sin definir si ese día no se puede dar ninguna hora.
  checkTime?: (time: string) => FreeSlot | string;
  // En lugar de las horas: aún se están buscando, o no se ha podido.
  status?: ReactNode;
}) {
  const dayLabel = parseDateKey(dateKey).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold">
        Horas libres
        <span className="block font-normal text-muted-foreground">
          {dayLabel}
        </span>
      </h2>
      {status ? (
        <div className="text-sm text-muted-foreground">{status}</div>
      ) : slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        // En el móvil las columnas van una debajo de otra: cada tramo es una
        // fila que se desliza de lado, para no bajar por una lista larga.
        <div className="space-y-3 lg:max-h-96 lg:overflow-y-auto lg:p-0.5 lg:pr-1">
          {(
            [
              ["Mañana", slots.filter((slot) => slot.time < "14:00")],
              ["Tarde", slots.filter((slot) => slot.time >= "14:00")],
            ] as const
          ).map(
            ([label, group]) =>
              group.length > 0 && (
                // Con el día en la clave, al cambiar de día la fila vuelve a la
                // primera hora.
                <div
                  key={`${dateKey} ${label}`}
                  role="group"
                  aria-label={label}
                >
                  <p className="mb-1.5 text-xs text-muted-foreground">
                    {label}
                  </p>
                  <div className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-0.5 lg:mx-0 lg:block lg:space-y-1.5 lg:overflow-visible lg:p-0">
                    {group.map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => onPick(slot)}
                        className="flex min-h-12 min-w-20 shrink-0 flex-col items-center justify-center rounded-lg border border-input bg-background px-3 text-sm transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-9 lg:w-full lg:flex-row lg:justify-between"
                      >
                        <span className="font-medium tabular-nums">
                          {slot.time}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {slot.practitionerIds
                            ? `${slot.practitionerIds.length} ${slot.practitionerIds.length === 1 ? "libre" : "libres"}`
                            : `${durationMinutes} min`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ),
          )}
        </div>
      )}
      {!status && checkTime && (
        <OtherTime key={dateKey} checkTime={checkTime} onPick={onPick} />
      )}
    </div>
  );
}
