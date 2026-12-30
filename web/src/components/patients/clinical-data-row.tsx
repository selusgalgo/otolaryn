"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

// Una línea de «Datos clínicos»: qué es, lo que hay escrito y «Editar» (o
// «Añadir», si está vacío). Al editar, el formulario se abre debajo, dentro de
// la misma línea. Lo vacío ocupa una línea en vez de una tarjeta.
export function ClinicalDataRow({
  title,
  empty,
  editing,
  onEdit,
  form,
  children,
}: {
  title: string;
  empty: boolean;
  editing: boolean;
  onEdit: () => void;
  form: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const wasEditing = useRef(false);

  // Al abrir el formulario el foco va a su primer campo y, al cerrarlo, vuelve
  // al botón: «Editar» desaparece y el foco se perdía. (El editor con formato
  // se enfoca solo al montarse.)
  useEffect(() => {
    if (editing && !wasEditing.current)
      formRef.current
        ?.querySelector<HTMLElement>("textarea, [role=checkbox]")
        ?.focus();
    if (wasEditing.current && !editing) buttonRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  return (
    <section
      aria-labelledby={titleId}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 border-t px-(--card-spacing) py-3 md:grid-cols-[11rem_minmax(0,1fr)_auto]"
    >
      <h3 id={titleId} className="text-sm font-medium tracking-normal md:py-1">
        {title}
      </h3>
      {editing ? (
        <div
          ref={formRef}
          className="col-span-2 col-start-1 min-w-0 md:col-start-2"
        >
          {form}
        </div>
      ) : (
        <>
          <div className="col-start-1 min-w-0 md:col-start-2 md:py-1">
            {empty ? (
              <p className="text-muted-foreground">Sin registrar</p>
            ) : (
              children
            )}
          </div>
          <Button
            ref={buttonRef}
            size="sm"
            variant="ghost"
            aria-label={`${empty ? "Añadir" : "Editar"}: ${title}`}
            className="col-start-2 row-span-2 row-start-1 -mr-3 text-primary md:col-start-3 md:row-span-1"
            onClick={onEdit}
          >
            {empty ? "Añadir" : "Editar"}
          </Button>
        </>
      )}
    </section>
  );
}
