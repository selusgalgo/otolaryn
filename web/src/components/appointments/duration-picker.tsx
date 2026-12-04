"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  MAX_DURATION,
  MIN_DURATION,
  isValidDuration,
} from "@/lib/appointment-durations";
import { cn } from "@/lib/utils";

// Duración de una cita: las de Configuración → Citas en un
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
    // En el móvil, una sola fila que se desliza de lado, como las horas libres.
    <div className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-0.5 lg:mx-0 lg:block lg:space-y-2 lg:overflow-visible lg:p-0">
      <div className="flex shrink-0 gap-2 lg:flex-wrap lg:gap-1.5">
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
              "min-h-10 shrink-0 rounded-lg border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-8 lg:px-2.5",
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
        className="h-10 w-20 shrink-0 lg:h-9 lg:w-24"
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
