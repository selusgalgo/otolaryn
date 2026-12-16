"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { cn } from "@/lib/utils";

export interface SearchableOption {
  id: string;
  label: string;
}

// Sin tildes ni mayúsculas: «sanitas» encuentra «Sanitas» y «asisa», «ASISA».
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

// Un desplegable en el que se escribe para filtrar, para listas largas como la
// de aseguradoras. El valor viaja en un input oculto con `name`, igual que el
// de un <select>. La lista se abre dentro del propio formulario, sin portal:
// dentro de un Dialog, un portal no deja hacer scroll con la rueda.
export function SearchableSelect({
  id,
  name,
  value,
  onChange,
  options,
  emptyLabel,
  noResultsLabel = "No hay ninguna con ese nombre",
  className,
  ...aria
}: {
  id: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  // null mientras se cargan.
  options: SearchableOption[] | null;
  // La opción que deja el campo vacío.
  emptyLabel: string;
  noResultsLabel?: string;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = options?.find((option) => option.id === value);
  const search = normalize(query);
  const choices: SearchableOption[] = search
    ? (options ?? []).filter((option) =>
        normalize(option.label).includes(search),
      )
    : [{ id: "", label: emptyLabel }, ...(options ?? [])];

  function show() {
    if (open) return;
    setQuery("");
    setActive(
      Math.max(0, value ? choices.findIndex((c) => c.id === value) : 0),
    );
    setOpen(true);
  }

  function close() {
    setQuery("");
    setOpen(false);
  }

  function choose(option: SearchableOption) {
    onChange(option.id);
    close();
  }

  // Esc cierra solo la lista, no el diálogo en el que está el formulario: Radix
  // escucha Esc en `document` durante la captura, así que hay que pararlo antes,
  // en `window`.
  useEffect(() => {
    if (!open) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.target !== inputRef.current) return;
      event.stopPropagation();
      event.preventDefault();
      setQuery("");
      setOpen(false);
    }
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [open]);

  // La opción activa, a la vista al moverse con las flechas.
  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) return show();
        setActive((i) => Math.min(i + 1, choices.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (!open) return show();
        setActive((i) => Math.max(i - 1, 0));
        break;
      case "Enter":
        // Que Intro elija la opción y no envíe el formulario.
        if (!open) return;
        event.preventDefault();
        if (choices[active]) choose(choices[active]);
        break;
      case "Tab":
        close();
        break;
    }
  }

  const optionId = (index: number) => `${listId}-${index}`;

  return (
    <div className={cn("relative", className)}>
      <input type="hidden" name={name} value={value} />
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && choices[active] ? optionId(active) : undefined
        }
        aria-busy={options === null}
        {...aria}
        value={open ? query : (selected?.label ?? "")}
        placeholder={selected?.label ?? emptyLabel}
        onFocus={show}
        onClick={show}
        onBlur={close}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "h-9 w-full rounded-lg border border-input bg-background pr-8 pl-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive",
          !open && "placeholder:text-foreground",
        )}
      />
      <ChevronUpDownIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {options === null && (
            <li className="px-2 py-2 text-muted-foreground">Cargando...</li>
          )}
          {options !== null && choices.length === 0 && (
            <li className="px-2 py-2 text-muted-foreground">
              {noResultsLabel}
            </li>
          )}
          {choices.map((option, index) => (
            <li
              key={option.id || "empty"}
              id={optionId(index)}
              data-index={index}
              role="option"
              aria-selected={option.id === value}
              // Sin esto el campo pierde el foco y la lista se cierra antes
              // del clic.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(option)}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-2",
                index === active && "bg-muted",
                option.id === "" && "text-muted-foreground",
              )}
            >
              <span className="truncate">{option.label}</span>
              {option.id === value && (
                <CheckIcon aria-hidden className="size-4 shrink-0" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
