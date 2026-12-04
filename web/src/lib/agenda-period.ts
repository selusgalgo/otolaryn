import { parseDateKey, toDateKey } from "@/lib/calendar-grid";

export function isDateKey(value?: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export function monthRange(dateKey: string): { from: string; to: string } {
  const date = parseDateKey(dateKey);
  return {
    from: toDateKey(new Date(date.getFullYear(), date.getMonth(), 1)),
    to: toDateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0)),
  };
}

// El mismo día en otro mes, o el último si ese mes es más corto.
export function shiftMonth(dateKey: string, delta: number): string {
  const date = parseDateKey(dateKey);
  const year = date.getFullYear();
  const month = date.getMonth() + delta;
  const lastDay = new Date(year, month + 1, 0).getDate();
  return toDateKey(new Date(year, month, Math.min(date.getDate(), lastDay)));
}

// El día activo de la agenda según la URL; nunca falta: el de ?date=; sin él,
// hoy si el mes visible es el actual y, si no, el día 1. ?from= solo llega de
// enlaces antiguos. Lo usan tanto el servidor como los componentes de
// cliente, que lo releen de la URL porque el día activo cambia con
// history.replaceState sin pasar por el servidor.
export function resolveActiveDay(
  params: { date?: string | null; from?: string | null },
  todayKey: string,
): string {
  if (isDateKey(params.date)) return params.date;
  const base = isDateKey(params.from) ? params.from : todayKey;
  const monthStart = monthRange(base).from;
  return monthStart.slice(0, 7) === todayKey.slice(0, 7)
    ? todayKey
    : monthStart;
}

export function agendaHref(date: string, practitionerId?: string): string {
  const search = new URLSearchParams({ date });
  if (practitionerId) search.set("practitionerId", practitionerId);
  return "/appointments?" + search.toString();
}
