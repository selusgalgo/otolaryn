"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// En pantallas estrechas, un bloque plegado tras una línea que resume lo que
// hay dentro y un «Cambiar» o «Ver» para abrirlo. En pantallas grandes (lg+)
// el bloque está siempre a la vista y la línea no existe. Para lo que en el
// móvil empuja fuera de la pantalla aquello a lo que se venía.
export function MobileFold({
  summary,
  action,
  children,
}: {
  summary: ReactNode;
  // Lo que se hace al abrirlo: «Cambiar», «Ver».
  action: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
      >
        <span className="min-w-0 font-medium">{summary}</span>
        <span className="shrink-0 font-medium text-primary">
          {open ? "Ocultar" : action}
        </span>
      </button>
      <div
        id={contentId}
        data-slot="mobile-fold-content"
        className={cn("max-lg:pt-3", !open && "max-lg:hidden")}
      >
        {children}
      </div>
    </>
  );
}
