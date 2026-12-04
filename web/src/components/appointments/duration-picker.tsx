"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const PRESETS = [15, 30, 45, 60];
// Los mismos límites que valida la API (CreateAppointmentDto).
const MIN_MINUTES = 5;
const MAX_MINUTES = 480;

// Duración de la cita que se va a dar: las habituales en un clic, o escrita a
// mano. Solo avisa con valores válidos; mientras se escribe uno que no lo es,
// las horas libres siguen con el anterior, y al salir del campo se restaura.
export function DurationPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (minutes: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((minutes) => (
          <button
            key={minutes}
            type="button"
            aria-pressed={value === minutes}
            onClick={() => {
              setDraft(null);
              onChange(minutes);
            }}
            className={cn(
              "min-h-8 rounded-lg border px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === minutes
                ? "border-primary bg-primary/5 text-primary"
                : "border-input bg-background hover:bg-muted",
            )}
          >
            {minutes} min
          </button>
        ))}
      </div>
      <Input
        type="number"
        min={MIN_MINUTES}
        max={MAX_MINUTES}
        step={5}
        aria-label="Duración en minutos"
        className="w-24"
        value={draft ?? value}
        onChange={(event) => {
          setDraft(event.target.value);
          const minutes = event.target.valueAsNumber;
          if (
            Number.isInteger(minutes) &&
            minutes >= MIN_MINUTES &&
            minutes <= MAX_MINUTES
          ) {
            onChange(minutes);
          }
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}
