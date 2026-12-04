"use client";

import { useSearchParams } from "next/navigation";
import { resolveActiveDay } from "@/lib/agenda-period";

// El día activo de la agenda leído de la URL actual, no del render del
// servidor: cambia con history.replaceState, que Next sincroniza con
// useSearchParams, y todo lo que enlaza a otro mes tiene que partir de ese
// día.
export function useAgendaAnchor(todayKey: string): string {
  const params = useSearchParams();
  return resolveActiveDay(
    { date: params.get("date"), from: params.get("from") },
    todayKey,
  );
}
