"use client";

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
      <div className="grid grid-cols-7 gap-1" data-testid="dias">
        {buildGrid(year, month).map((cell) => {
          const key = toDateKey(cell.date);

          if (!cell.inMonth) {
            return (
              <NavItem
                key={key}
                to={dayTarget(key)}
                className="flex h-12 items-center justify-center rounded-lg text-sm text-muted-foreground/40 transition-colors hover:bg-muted"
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
              onClick={() => onSelectDay(key)}
            />
          );
        })}
      </div>
      <OccupancyLegend />
    </div>
  );
}
