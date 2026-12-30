"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { PatientInsurance } from "@/components/patients/patient-insurance";
import { usePatientSearch } from "@/components/patients/use-patient-search";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { patientIdentityLine } from "@/lib/patient-identity";

// Ctrl+K o ⌘K, desde cualquier pantalla. Con otro diálogo abierto no: se
// estaría a medias de algo.
export function useSearchShortcut(onOpen: () => void) {
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  }, [onOpen]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey
      )
        return;
      event.preventDefault();
      if (document.querySelector('[role="dialog"], [role="alertdialog"]'))
        return;
      onOpenRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

// El buscador de pacientes de la barra: escribir y abrir la ficha. Los
// resultados son enlaces, así que si queda algo sin guardar en la pantalla, el
// aviso de la app pregunta antes de salir.
export function GlobalSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-4 flex max-h-[85dvh] translate-y-0 flex-col sm:top-24 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Buscar paciente</DialogTitle>
          <DialogDescription className="sr-only">
            Escribe y elige a quién abrir. Con las flechas pasas de un resultado
            a otro.
          </DialogDescription>
        </DialogHeader>
        <SearchBody onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SearchBody({ onDone }: { onDone: () => void }) {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const { results, searching, failed } = usePatientSearch(query);
  const text = query.trim();
  const shown = text ? results : [];
  const status = !text
    ? "Por nombre, documento, teléfono o nº de historia."
    : searching
      ? "Buscando..."
      : failed
        ? "No se ha podido buscar. Inténtalo de nuevo."
        : shown.length === 0
          ? "No hay ningún paciente con esos datos."
          : shown.length === 1
            ? "1 paciente encontrado"
            : `${shown.length} pacientes encontrados`;

  function onKeyDown(event: React.KeyboardEvent) {
    const links = [
      ...(listRef.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []),
    ];
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "ArrowDown" && links.length > 0) {
      event.preventDefault();
      links[Math.min(current + 1, links.length - 1)].focus();
    } else if (event.key === "ArrowUp" && current >= 0) {
      event.preventDefault();
      if (current === 0) inputRef.current?.focus();
      else links[current - 1].focus();
    } else if (
      // Intro abre la ficha si no hay duda de cuál: con varias, hay que elegir.
      event.key === "Enter" &&
      event.target === inputRef.current &&
      !searching &&
      links.length === 1
    ) {
      event.preventDefault();
      links[0].click();
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-3" onKeyDown={onKeyDown}>
      <div className="relative">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="search"
          aria-label="Buscar paciente"
          aria-describedby={id}
          autoComplete="off"
          placeholder="Nombre, documento o teléfono"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-11 pl-10"
        />
      </div>
      <p id={id} role="status" className="text-sm text-muted-foreground">
        {status}
      </p>
      {shown.length > 0 && (
        <ul
          ref={listRef}
          aria-label="Pacientes encontrados"
          className="min-h-0 divide-y overflow-y-auto"
        >
          {shown.map((patient) => (
            <li key={patient.id}>
              <Link
                href={`/patients/${patient.id}`}
                onClick={onDone}
                className="block rounded-md px-3 py-3 hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                <span className="block text-sm font-medium">
                  {patient.firstName} {patient.lastName}
                </span>
                <span className="block text-detail text-muted-foreground">
                  {patientIdentityLine(patient)}
                </span>
                <PatientInsurance patient={patient} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
