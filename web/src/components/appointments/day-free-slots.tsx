"use client";

import { parseDateKey } from "@/lib/calendar-grid";

export interface FreeSlot {
  time: string;
  // Profesionales libres a esa hora; null cuando la agenda es de uno solo.
  practitionerIds: string[] | null;
}

// Columna derecha de la Agenda: las horas a las que se puede dar una cita el
// día activo. Pulsar una abre «Nueva cita» con todo decidido menos el
// paciente.
export function DayFreeSlots({
  dateKey,
  slots,
  emptyMessage,
  durationMinutes,
  onPick,
}: {
  dateKey: string;
  slots: FreeSlot[];
  // Por qué no hay ninguna hora que ofrecer.
  emptyMessage: string;
  durationMinutes: number;
  onPick: (slot: FreeSlot) => void;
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
      {slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <div className="max-h-96 space-y-3 overflow-y-auto p-0.5 pr-1">
          {(
            [
              ["Mañana", slots.filter((slot) => slot.time < "14:00")],
              ["Tarde", slots.filter((slot) => slot.time >= "14:00")],
            ] as const
          ).map(
            ([label, group]) =>
              group.length > 0 && (
                <div key={label} role="group" aria-label={label}>
                  <p className="mb-1.5 text-xs text-muted-foreground">
                    {label}
                  </p>
                  <div className="space-y-1.5">
                    {group.map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => onPick(slot)}
                        className="flex min-h-9 w-full items-center justify-between rounded-lg border border-input bg-background px-3 text-sm transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
    </div>
  );
}
