"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  MAX_DURATION,
  MIN_DURATION,
  isValidDuration,
} from "@/lib/appointment-durations";
import { cn } from "@/lib/utils";

// Duración de la cita que se va a dar: las de Configuración → Citas en un
// clic, o escrita a mano. Solo avisa con valores válidos; mientras se escribe uno que no lo es,
// las horas libres siguen con el anterior, y al salir del campo se restaura.
export function DurationPicker({
  options,
  value,
  onChange,
}: {
  options: number[];
  value: number;
  onChange: (minutes: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {options.map((minutes) => (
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
        min={MIN_DURATION}
        max={MAX_DURATION}
        step={5}
        aria-label="Duración en minutos"
        className="w-24"
        value={draft ?? value}
        onChange={(event) => {
          setDraft(event.target.value);
          const minutes = event.target.valueAsNumber;
          if (isValidDuration(minutes)) onChange(minutes);
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}
