"use client";

import { useEffect, useRef } from "react";

// Al cambiar de paso, el foco va al título nuevo: quien usa teclado o lector de
// pantalla no se queda en un botón que ya no está.
export function StepHeading({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className="text-2xl font-semibold tracking-tight outline-none"
    >
      {children}
    </h1>
  );
}
