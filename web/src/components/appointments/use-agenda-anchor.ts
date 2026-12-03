"use client";

import { useSearchParams } from "next/navigation";
import { resolveAnchor, type AgendaView } from "@/lib/agenda-period";

// El día de referencia de la agenda leído de la URL actual, no del render del
// servidor: en Mes el día activo cambia con history.replaceState, que Next
// sincroniza con useSearchParams, y todo lo que enlaza a otro periodo tiene
// que partir de ese día.
export function useAgendaAnchor(view: AgendaView, todayKey: string): string {
  const params = useSearchParams();
  return resolveAnchor(
    view,
    { date: params.get("date"), from: params.get("from") },
    todayKey,
  );
}
