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
  closedDayMessage,
  computeDayOccupancy,
  type DayOccupancy,
  type OccupancyAppointment,
} from "@/lib/occupancy";
import type { Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

// El color solo lo da el punto: verde, naranja o rojo según el hueco que
// quede. `onActive` es el mismo color en un tono que se lee sobre el gris
// oscuro del día marcado.
const DOTS: Record<
  Exclude<DayOccupancy, "closed">,
  { label: string; dot: string; onActive: string }
> = {
  free: {
    label: "Bastante hueco",
    dot: "bg-emerald-600",
    onActive: "bg-emerald-400",
  },
  partial: {
    label: "Poco hueco",
    dot: "bg-orange-500",
    onActive: "bg-orange-400",
  },
  full: { label: "Completo", dot: "bg-red-600", onActive: "bg-red-400" },
};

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

          const isActive = key === activeKey;
          const isToday = key === todayKey;
          const isPast = cell.date < parseDateKey(todayKey);
          const dayAppointments = appointmentsByDay.get(key) ?? [];
          const count = dayAppointments.filter(
            (a) => a.status !== "cancelled",
          ).length;
          const occupancy = computeDayOccupancy(
            cell.date,
            dayAppointments,
            schedule,
            practitionerIds,
          );
          const isClosed = occupancy === "closed";
          // Un día pasado o cerrado no tiene hueco que ofrecer: sin fondo y,
          // si tuvo citas, con un punto gris que solo dice que las hay.
          const isBookable = !isPast && !isClosed;
          const dot = isBookable ? DOTS[occupancy] : null;
          const countLabel =
            count === 0
              ? "Sin citas"
              : `${count} ${count === 1 ? "cita" : "citas"}`;
          const stateLabel = isClosed
            ? closedDayMessage(cell.date, schedule, practitionerIds)
            : dot && count > 0
              ? dot.label
              : undefined;

          return (
            <button
              key={key}
              type="button"
              title={[countLabel, stateLabel].filter(Boolean).join(". ")}
              aria-label={[
                cell.date.toLocaleDateString("es-ES", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }),
                countLabel,
                stateLabel,
              ]
                .filter(Boolean)
                .join(". ")}
              aria-pressed={isActive}
              aria-current={isToday ? "date" : undefined}
              onClick={() => onSelectDay(key)}
              className={cn(
                "relative flex h-12 w-full items-center justify-center rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                isBookable
                  ? "bg-gray-100 font-semibold text-gray-900 hover:bg-gray-200"
                  : "text-muted-foreground hover:bg-muted",
                isToday && "font-bold ring-1 ring-inset ring-gray-500",
                isActive && "bg-gray-800 text-white hover:bg-gray-800",
              )}
            >
              {cell.date.getDate()}
              {count > 0 && (
                <span
                  aria-hidden="true"
                  data-dot={dot ? occupancy : "none"}
                  className={cn(
                    "absolute bottom-1.5 size-1.5 rounded-full",
                    dot ? (isActive ? dot.onActive : dot.dot) : "bg-gray-400",
                  )}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Días con citas:</span>
        {Object.values(DOTS).map((item) => (
          <span key={item.label} className="flex items-center gap-2">
            <span className={cn("size-2 rounded-full", item.dot)} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
