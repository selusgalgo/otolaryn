"use client";

import type { KeyboardEvent } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";

// Los huecos libres de una columna de la Agenda por horas, cada uno un botón
// en su sitio. Con el tabulador se entra una vez por columna y se recorren con
// las flechas: si no, una semana serían más de cien paradas.
export function FreeSlotButtons({
  label,
  times,
  top,
  height,
  onPick,
}: {
  label: string;
  times: string[];
  top: (time: string) => number;
  height: number;
  onPick: (time: string) => void;
}) {
  if (times.length === 0) return null;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    const buttons = [...event.currentTarget.querySelectorAll("button")];
    const target =
      buttons[buttons.indexOf(event.target as HTMLButtonElement) + step];
    if (!target) return;
    event.preventDefault();
    target.focus();
  }

  return (
    <div role="group" aria-label={label} onKeyDown={onKeyDown}>
      {times.map((time, i) => (
        <button
          key={time}
          type="button"
          tabIndex={i === 0 ? 0 : -1}
          onClick={() => onPick(time)}
          aria-label={`Dar cita a las ${time}`}
          className="group/slot absolute inset-x-1 flex items-center gap-1 rounded-md border border-dashed border-transparent px-2 text-xs font-medium text-primary outline-none hover:border-primary hover:bg-info-soft focus-visible:border-primary focus-visible:bg-info-soft focus-visible:ring-2 focus-visible:ring-ring"
          style={{ top: top(time) + 1, height }}
        >
          {/* Al pasar por encima; donde no hay ratón, siempre se ve el «+». */}
          <PlusIcon
            aria-hidden
            className="size-3.5 shrink-0 opacity-0 group-hover/slot:opacity-100 group-focus-visible/slot:opacity-100 pointer-coarse:opacity-60"
          />
          <span className="truncate opacity-0 group-hover/slot:opacity-100 group-focus-visible/slot:opacity-100">
            {time}
          </span>
        </button>
      ))}
    </div>
  );
}
