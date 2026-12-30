"use client";

import { useId, type KeyboardEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { NavItem, type NavTarget } from "@/components/appointments/nav-item";
import { shiftMonth } from "@/lib/agenda-period";
import {
  WEEKDAYS,
  buildGrid,
  formatMonthLabel,
  parseDateKey,
  toDateKey,
} from "@/lib/calendar-grid";
import {
  OccupancyDayButton,
  OccupancyLegend,
} from "@/components/appointments/occupancy-day";
import type { OccupancyAppointment } from "@/lib/occupancy";
import type { Schedule } from "@/lib/types";

interface OccupancyCalendarProps {
  year: number;
  month: number; // 0-indexed, JS Date convention
  // Las citas del mes por día, ya acotadas al profesional filtrado.
  appointmentsByDay: Map<string, OccupancyAppointment[]>;
  schedule: Schedule;
  // El profesional filtrado o, con "Todos", cada uno como una agenda en paralelo
  // (ver occupancy.ts). Sin definir para un profesional, que solo ve la suya.
  practitionerIds?: string[];
  todayKey: string;
  activeKey: string;
  onSelectDay: (dateKey: string) => void;
  // A dónde lleva un día de otro mes.
  dayTarget: (dateKey: string) => NavTarget;
}

// Cuántas casillas mueve cada flecha en la rejilla de siete columnas.
const ARROW_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

// Con el tabulador se entra una sola vez en los días y se recorren con las
// flechas (Inicio y Fin: principio y final de la semana); si no, llegar a un
// día eran decenas de pulsaciones. Intro o Espacio lo eligen, como siempre.
function moveBetweenDays(event: KeyboardEvent<HTMLDivElement>) {
  const cells = [...event.currentTarget.children] as HTMLElement[];
  const index = cells.indexOf(event.target as HTMLElement);
  if (index < 0) return;
  const weekStart = index - (index % 7);
  const next =
    event.key === "Home"
      ? weekStart
      : event.key === "End"
        ? weekStart + 6
        : event.key in ARROW_STEPS
          ? index + ARROW_STEPS[event.key]
          : null;
  if (next === null || !cells[next]) return;
  event.preventDefault();
  cells[next].focus();
}

// Columna central de SlotPicker. Cada día es un único botón que lo marca como
// activo; los días de meses vecinos llevan a ese mes con ese día activo.
export function OccupancyCalendar({
  year,
  month,
  appointmentsByDay,
  schedule,
  practitionerIds,
  todayKey,
  activeKey,
  onSelectDay,
  dayTarget,
}: OccupancyCalendarProps) {
  const hintId = useId();
  const grid = buildGrid(year, month);
  const inMonth = grid
    .filter((cell) => cell.inMonth)
    .map((c) => toDateKey(c.date));
  // El día que recibe el tabulador: el marcado; si es de otro mes, hoy o el 1.
  const tabStop =
    [activeKey, todayKey].find((key) => inMonth.includes(key)) ?? inMonth[0];
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <NavItem
          to={dayTarget(shiftMonth(activeKey, -1))}
          aria-label="Mes anterior"
          className="rounded-md p-2 text-muted-foreground hover:bg-muted"
        >
          <ChevronLeftIcon className="size-4" />
        </NavItem>
        <span className="font-semibold">{formatMonthLabel(year, month)}</span>
        <NavItem
          to={dayTarget(shiftMonth(activeKey, 1))}
          aria-label="Mes siguiente"
          className="rounded-md p-2 text-muted-foreground hover:bg-muted"
        >
          <ChevronRightIcon className="size-4" />
        </NavItem>
      </div>
      <div className="grid grid-cols-7 gap-1 pb-2 text-center text-xs text-muted-foreground">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <p id={hintId} className="sr-only">
        Usa las flechas para moverte entre los días.
      </p>
      <div
        role="group"
        aria-label={`Días de ${formatMonthLabel(year, month)}`}
        aria-describedby={hintId}
        onKeyDown={moveBetweenDays}
        className="grid grid-cols-7 gap-1"
        data-testid="dias"
      >
        {grid.map((cell) => {
          const key = toDateKey(cell.date);

          if (!cell.inMonth) {
            return (
              <NavItem
                key={key}
                to={dayTarget(key)}
                tabIndex={-1}
                className="flex h-12 items-center justify-center rounded-lg text-sm text-muted-foreground/40 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {cell.date.getDate()}
              </NavItem>
            );
          }

          return (
            <OccupancyDayButton
              key={key}
              date={cell.date}
              appointments={appointmentsByDay.get(key) ?? []}
              schedule={schedule}
              practitionerIds={practitionerIds}
              isActive={key === activeKey}
              isToday={key === todayKey}
              isPast={cell.date < parseDateKey(todayKey)}
              tabIndex={key === tabStop ? 0 : -1}
              onClick={() => onSelectDay(key)}
            />
          );
        })}
      </div>
      <OccupancyLegend />
    </div>
  );
}
