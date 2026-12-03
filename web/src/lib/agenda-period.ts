import { parseDateKey, toDateKey } from "@/lib/calendar-grid";

export type AgendaView = "day" | "week" | "month";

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

export function addDays(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function startOfWeek(dateKey: string): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return toDateKey(date);
}

export function rangeForView(
  view: AgendaView,
  anchor: string,
): { from: string; to: string } {
  if (view === "day") return { from: anchor, to: anchor };
  if (view === "week") {
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 6) };
  }
  const date = parseDateKey(anchor);
  return {
    from: toDateKey(new Date(date.getFullYear(), date.getMonth(), 1)),
    to: toDateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0)),
  };
}

export function shiftAnchor(
  view: AgendaView,
  anchor: string,
  delta: number,
): string {
  const date = parseDateKey(anchor);
  if (view === "day") {
    date.setDate(date.getDate() + delta);
    return toDateKey(date);
  }
  if (view === "week") {
    date.setDate(date.getDate() + delta * 7);
    return toDateKey(date);
  }
  const targetMonth = new Date(date.getFullYear(), date.getMonth() + delta, 1);
  const targetLastDay = new Date(
    targetMonth.getFullYear(),
    targetMonth.getMonth() + 1,
    0,
  ).getDate();
  return toDateKey(
    new Date(
      targetMonth.getFullYear(),
      targetMonth.getMonth(),
      Math.min(date.getDate(), targetLastDay),
    ),
  );
}

// El día de referencia de la agenda según la URL. En Mes siempre hay un día
// activo: el de ?date=; sin él, hoy si el mes visible es el actual y, si no,
// el día 1. Lo usan tanto el servidor como los componentes de cliente, que
// lo releen de la URL porque el día activo cambia con history.replaceState
// sin pasar por el servidor.
export function resolveAnchor(
  view: AgendaView,
  params: { date?: string | null; from?: string | null },
  todayKey: string,
): string {
  const date = isDateKey(params.date) ? params.date : undefined;
  if (date) return date;
  const from = isDateKey(params.from) ? params.from : undefined;
  const base = from ?? todayKey;
  if (view !== "month") return base;
  const monthStart = rangeForView("month", base).from;
  return monthStart.slice(0, 7) === todayKey.slice(0, 7)
    ? todayKey
    : monthStart;
}

export function periodHref(
  view: AgendaView,
  date: string,
  practitionerId?: string,
): string {
  const range = rangeForView(view, date);
  const search = new URLSearchParams();
  search.set("view", view);
  search.set("date", date);
  search.set("from", range.from);
  search.set("to", range.to);
  if (practitionerId) search.set("practitionerId", practitionerId);
  return "/appointments?" + search.toString();
}
