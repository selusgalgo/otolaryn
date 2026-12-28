import { parseDateKey } from "@/lib/calendar-grid";
import type { Roster, RosterBlock, RosterPractitionerDay } from "@/lib/types";

// El cuadrante parte cada día en mañana y tarde. Un tramo es de mañana si
// empieza antes de las 15:00 y de tarde si termina después; uno de 9 a 20
// cuenta en las dos.
export const AFTERNOON_STARTS = "15:00";

export type Half = "morning" | "afternoon";

// Cómo está esa mitad del día:
// - work: pasa consulta.
// - partial: pasa consulta, pero tiene una ausencia en parte de esas horas.
// - absent: tenía consulta y está ausente todas esas horas.
// - closure: la clínica cierra (festivo o cierre) cuando le tocaba consulta.
// - off: no le toca consulta.
export type HalfState = "work" | "partial" | "absent" | "closure" | "off";

type ClosureBlock = RosterBlock & { holiday: string | null };

// En minutos desde medianoche, [start, end).
interface Range {
  start: number;
  end: number;
}

const DAY_END = 24 * 60;

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function fromMinutes(total: number): string {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const HALVES: Record<Half, Range> = {
  morning: { start: 0, end: toMinutes(AFTERNOON_STARTS) },
  afternoon: { start: toMinutes(AFTERNOON_STARTS), end: DAY_END },
};

function clip(range: Range, to: Range): Range | null {
  const start = Math.max(range.start, to.start);
  const end = Math.min(range.end, to.end);
  return start < end ? { start, end } : null;
}

function blockRange(block: RosterBlock): Range {
  return {
    start: block.startTime ? toMinutes(block.startTime) : 0,
    end: block.endTime ? toMinutes(block.endTime) : DAY_END,
  };
}

function workIn(day: RosterPractitionerDay, half: Half): Range[] {
  return day.slots
    .map((slot) =>
      clip(
        { start: toMinutes(slot.startTime), end: toMinutes(slot.endTime) },
        HALVES[half],
      ),
    )
    .filter((range): range is Range => range !== null);
}

// Minutos de `ranges` que tapa algún bloque. `ranges` no se solapan entre sí
// (son los tramos de un día).
function coveredMinutes(ranges: Range[], blocks: Range[]): number {
  let total = 0;
  for (const range of ranges) {
    // Los trozos del tramo tapados por cada bloque, unidos para no contar dos
    // veces lo que tapan dos bloques a la vez.
    const pieces = blocks
      .map((block) => clip(block, range))
      .filter((piece): piece is Range => piece !== null)
      .sort((a, b) => a.start - b.start);
    let reached = range.start;
    for (const piece of pieces) {
      const start = Math.max(piece.start, reached);
      if (piece.end > start) {
        total += piece.end - start;
        reached = piece.end;
      }
    }
  }
  return total;
}

export function halfState(
  day: RosterPractitionerDay,
  closures: RosterBlock[],
  half: Half,
): HalfState {
  const work = workIn(day, half);
  if (work.length === 0) return "off";
  const total = work.reduce((sum, range) => sum + range.end - range.start, 0);
  const closureRanges = closures.map(blockRange);
  if (coveredMinutes(work, closureRanges) === total) return "closure";
  const away = coveredMinutes(work, [
    ...closureRanges,
    ...day.absences.map(blockRange),
  ]);
  if (away === total) return "absent";
  return away > 0 ? "partial" : "work";
}

function hours({ start, end }: Range): string {
  return `${fromMinutes(start)} a ${fromMinutes(end)}`;
}

// El día en palabras, para el lector de pantalla y el texto al pasar el
// ratón: «Mañana de 9:00 a 14:00 · Ausente de 10:00 a 12:00».
export function describeDay(
  day: RosterPractitionerDay,
  closures: ClosureBlock[],
): string {
  // Si la clínica cierra todo el día no hay horas que contar: solo el cierre.
  const wholeDay = closures.find((closure) => !closure.startTime);
  if (wholeDay) {
    const what = wholeDay.holiday
      ? `Festivo: ${wholeDay.holiday}`
      : "Clínica cerrada";
    return day.period ? `${what} · Turno por fechas` : what;
  }
  const parts: string[] = [];
  for (const half of ["morning", "afternoon"] as const) {
    const ranges = workIn(day, half);
    if (ranges.length > 0) {
      parts.push(
        `${half === "morning" ? "Mañana" : "Tarde"} de ${ranges.map(hours).join(" y de ")}`,
      );
    }
  }
  if (parts.length === 0) parts.push("No pasa consulta");
  if (day.period) parts.push("Turno por fechas");
  for (const block of day.absences) {
    parts.push(
      block.startTime
        ? `Ausente de ${hours(blockRange(block))}`
        : "Ausente todo el día",
    );
  }
  for (const closure of closures) {
    const what = closure.holiday
      ? `Festivo: ${closure.holiday}`
      : "Clínica cerrada";
    parts.push(
      closure.startTime ? `${what} de ${hours(blockRange(closure))}` : what,
    );
  }
  return parts.join(" · ");
}

// "2027-01" ± meses.
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(year, number - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function closuresOn(roster: Roster, date: string): ClosureBlock[] {
  return roster.days.find((day) => day.date === date)?.closures ?? [];
}

// Los días del mes por semanas, de lunes a domingo: la primera y la última
// pueden ir incompletas.
export function weeksOf(dates: string[]): string[][] {
  const weeks: string[][] = [];
  for (const date of dates) {
    if (weeks.length === 0 || parseDateKey(date).getDay() === 1) weeks.push([]);
    weeks[weeks.length - 1].push(date);
  }
  return weeks;
}

// La semana que se enseña: la pedida («last» es la última, al volver desde el
// mes siguiente), la de hoy o, en otro mes, la primera.
export function weekIndex(
  weeks: string[][],
  requested: string | undefined,
  todayKey: string,
): number {
  if (requested === "last") return weeks.length - 1;
  const number = Number(requested);
  if (Number.isInteger(number) && number >= 1 && number <= weeks.length)
    return number - 1;
  return Math.max(
    0,
    weeks.findIndex((week) => week.includes(todayKey)),
  );
}

// Lo que se ve en la leyenda y en cada mitad. Lo de siempre, en suave, para
// que resalte lo que cambia: ausencias y turnos por fechas. Las ausencias y
// los cierres van rayados, para no depender solo del color.
export const HALF_STYLES: Record<
  Exclude<HalfState, "off">,
  { label: string; className: string }
> = {
  work: { label: "Pasa consulta", className: "bg-primary/20" },
  partial: {
    label: "Ausente unas horas",
    className:
      "bg-primary/20 bg-[image:repeating-linear-gradient(135deg,transparent_0_3px,rgb(217_119_6)_3px_6px)]",
  },
  absent: {
    label: "Ausente",
    className:
      "bg-[rgb(217_119_6)] bg-[image:repeating-linear-gradient(135deg,transparent_0_4px,rgb(255_255_255/0.35)_4px_6px)]",
  },
  closure: {
    label: "Festivo o cierre",
    className:
      "bg-muted bg-[image:repeating-linear-gradient(135deg,transparent_0_3px,rgb(0_0_0/0.15)_3px_6px)]",
  },
};

// Un turno por fechas cambia lo de siempre: en azul fuerte.
export const PERIOD_CLASS = "bg-primary";
