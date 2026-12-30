"use client";

import { Fragment, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SEGMENTED, segmentClass } from "@/components/ui/segmented";
import {
  HISTORY_FILTERS,
  historyHref,
  historyVisibility,
  type HistoryFilter,
  type HistoryRow,
} from "@/lib/patient-history";

// Una línea ya pintada (un <li>), con lo justo para saber si se enseña.
export interface HistoryListRow extends HistoryRow {
  key: string;
  node: ReactNode;
}

const EMPTY: Record<HistoryFilter, string> = {
  all: "Sin consultas ni citas anteriores.",
  consultas: "Sin consultas todavía.",
  citas: "Sin citas anteriores.",
};

// Lo de dentro de «Historia»: qué se enseña (todo, solo consultas o solo
// citas), las citas por llegar, la lista y sus páginas. El filtro no pide nada
// al servidor: solo oculta líneas. Se apunta en la dirección para que siga
// puesto al cambiar de página o recargar.
export function PatientHistoryList({
  patientId,
  page,
  pages,
  initialFilter,
  upcoming,
  rows,
  notes,
  hasAgenda,
}: {
  patientId: string;
  page: number;
  pages: number;
  initialFilter: HistoryFilter;
  // Las citas por llegar, ya pintadas. null: sin acceso a la Agenda o en una
  // página que no es la primera.
  upcoming: ReactNode[] | null;
  rows: HistoryListRow[];
  // Qué citas no se enseñan y por qué.
  notes: string[];
  // Sin acceso a la Agenda solo hay consultas: no hay nada que filtrar.
  hasAgenda: boolean;
}) {
  const [filter, setFilter] = useState<HistoryFilter>(initialFilter);
  const [expanded, setExpanded] = useState(false);
  const { visible, foldable } = historyVisibility(rows, filter, expanded);
  const shown = rows.filter((_, i) => visible[i]);

  function choose(next: HistoryFilter) {
    setFilter(next);
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("historia");
    else url.searchParams.set("historia", next);
    window.history.replaceState(null, "", url);
  }

  return (
    <>
      {hasAgenda && (
        <div
          role="group"
          aria-label="Qué se muestra de la historia"
          className="border-t px-(--card-spacing) py-3"
        >
          <div className={SEGMENTED}>
            {HISTORY_FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => choose(id)}
                className={segmentClass(filter === id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {upcoming && filter !== "consultas" && (
        <section aria-labelledby="proximas-citas" className="border-t">
          <h3
            id="proximas-citas"
            className="px-(--card-spacing) pt-3 text-sm font-medium tracking-normal"
          >
            Próximas citas
          </h3>
          {upcoming.length === 0 ? (
            <p className="px-(--card-spacing) pb-3 text-muted-foreground">
              Ninguna.
            </p>
          ) : (
            <ul className="divide-y">{upcoming}</ul>
          )}
        </section>
      )}
      <section
        aria-label={
          filter === "consultas"
            ? "Consultas"
            : filter === "citas"
              ? "Citas anteriores"
              : "Consultas y citas anteriores"
        }
        className="border-t"
      >
        {shown.length === 0 ? (
          <EmptyState
            className="p-(--card-spacing)"
            title={EMPTY[hasAgenda ? filter : "consultas"]}
          />
        ) : (
          <ul className="divide-y">
            {shown.map((row) => (
              <Fragment key={row.key}>{row.node}</Fragment>
            ))}
          </ul>
        )}
        {foldable > 0 && (
          <div className="border-t px-(--card-spacing) py-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-expanded={expanded}
              onClick={() => setExpanded((current) => !current)}
              className="-ml-3 text-primary"
            >
              {expanded
                ? "Ver menos citas"
                : `Ver ${foldable} citas más antiguas`}
            </Button>
          </div>
        )}
      </section>
      {notes.length > 0 && (
        <p className="border-t px-(--card-spacing) py-3 text-xs text-muted-foreground">
          {notes.join(" ")}
        </p>
      )}
      {pages > 1 && (
        <nav
          aria-label="Páginas de la historia"
          className="flex flex-wrap items-center justify-between gap-3 border-t px-(--card-spacing) py-3"
        >
          <span className="text-muted-foreground">
            Página {page} de {pages}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Button asChild size="sm" variant="outline">
                <Link href={historyHref(patientId, page - 1, filter)}>
                  <ChevronLeftIcon data-icon="inline-start" />
                  Más recientes
                </Link>
              </Button>
            )}
            {page < pages && (
              <Button asChild size="sm" variant="outline">
                <Link href={historyHref(patientId, page + 1, filter)}>
                  Más antiguas
                  <ChevronRightIcon data-icon="inline-end" />
                </Link>
              </Button>
            )}
          </div>
        </nav>
      )}
    </>
  );
}
