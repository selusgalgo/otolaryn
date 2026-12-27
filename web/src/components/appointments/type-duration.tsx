"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AppointmentType } from "@/lib/types";

const LINK = "font-medium text-primary underline-offset-4 hover:underline";

// Con un tipo de cita, la duración sale del tipo: se dice, y cambiarla es una
// excepción que se pide aparte. Dos selectores juntos, cada uno con sus
// minutos, no dejaban claro cuál valía. Va con key={type.id}: al elegir otro
// tipo se vuelve a plegar.
export function TypeDuration({
  type,
  minutes,
  fits = true,
  onReset,
  children,
}: {
  type: Pick<AppointmentType, "name" | "durationMinutes">;
  minutes: number;
  // Si la duración del tipo cabe en el hueco elegido.
  fits?: boolean;
  onReset: () => void;
  // El selector de duración, que solo se ve al pedirlo.
  children: ReactNode;
}) {
  const [changing, setChanging] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  // El botón pulsado desaparece: el cursor pasa a lo que ocupa su lugar.
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const target = changing
      ? pickerRef.current?.querySelector<HTMLElement>(
          '[aria-pressed="true"], input, select',
        )
      : changeRef.current;
    target?.focus();
  }, [changing]);

  function show(picker: boolean) {
    moveFocus.current = true;
    setChanging(picker);
  }

  const own = type.durationMinutes;
  if (!changing) {
    return (
      <div className="flex flex-wrap items-center gap-x-2 text-sm">
        <p className="text-muted-foreground">
          Dura {minutes} min
          {minutes !== own &&
            `, en vez de ${own}${fits ? "" : ": no caben en este hueco"}`}
        </p>
        <button
          ref={changeRef}
          type="button"
          aria-label="Cambiar la duración"
          onClick={() => show(true)}
          className={LINK}
        >
          Cambiar
        </button>
      </div>
    );
  }
  return (
    <div ref={pickerRef} className="space-y-2">
      {children}
      {minutes !== own && fits && (
        <div className="flex flex-wrap items-center gap-x-2 text-sm">
          <p className="text-muted-foreground">
            Por defecto, «{type.name}» dura {own} min.
          </p>
          <button
            type="button"
            onClick={() => {
              onReset();
              show(false);
            }}
            className={LINK}
          >
            Volver a {own} min
          </button>
        </div>
      )}
    </div>
  );
}
