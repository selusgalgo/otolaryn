"use client";

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// El buscador de la lista: filtra mientras se escribe, sin botón. La búsqueda
// vive en la dirección de la página (se puede recargar, volver atrás o
// compartir), y al cambiarla se conserva el orden y se vuelve a la página 1.
export function PatientsSearch({
  search,
  sortBy,
  sortDir,
  total,
}: {
  search: string;
  sortBy?: string;
  sortDir?: string;
  total: number;
}) {
  const router = useRouter();
  const [text, setText] = useState(search);
  const [pending, startTransition] = useTransition();
  // Búsquedas pedidas que aún no han llegado. Si se sigue escribiendo, la
  // respuesta a lo de antes no debe pisar el texto; un cambio que viene de
  // fuera (el botón de atrás, «Pacientes» en el menú), sí.
  const sent = useRef<string[]>([]);

  useEffect(() => {
    const index = sent.current.indexOf(search);
    if (index >= 0) {
      sent.current.splice(0, index + 1);
      return;
    }
    sent.current = [];
    setText(search);
  }, [search]);

  function go(value: string) {
    const next = value.trim();
    if (next === (sent.current.at(-1) ?? search)) return;
    sent.current.push(next);
    const query = new URLSearchParams();
    if (next) query.set("search", next);
    if (sortBy) {
      query.set("sortBy", sortBy);
      if (sortDir) query.set("sortDir", sortDir);
    }
    const suffix = query.toString();
    startTransition(() =>
      router.replace(`/patients${suffix ? `?${suffix}` : ""}`, {
        scroll: false,
      }),
    );
  }
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    const timer = setTimeout(() => goRef.current(text), 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <form
      action="/patients"
      role="search"
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        go(text);
      }}
    >
      <Label htmlFor="search">Buscar paciente</Label>
      <div className="relative">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="search"
          name="search"
          type="search"
          autoComplete="off"
          maxLength={100}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Nombre, documento o teléfono"
          className="h-11 pl-10"
        />
      </div>
      <p
        role="status"
        className={
          search || pending ? "text-sm text-muted-foreground" : "sr-only"
        }
      >
        {pending
          ? "Buscando..."
          : search
            ? total === 1
              ? "1 paciente encontrado"
              : `${total} pacientes encontrados`
            : ""}
      </p>
    </form>
  );
}
