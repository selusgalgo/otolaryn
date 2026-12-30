import {
  ENDED_DAY_LABEL,
  OCCUPANCY_DOTS,
  closedDayMessage,
  computeDayOccupancy,
  type OccupancyAppointment,
} from "@/lib/occupancy";
import type { Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

interface OccupancyDayButtonProps {
  date: Date;
  // Las citas de ese día, ya acotadas al profesional filtrado.
  appointments: OccupancyAppointment[];
  schedule: Schedule;
  // El profesional filtrado o, con "Todos", cada uno como una agenda en
  // paralelo (ver occupancy.ts). Sin definir para un profesional, que solo ve
  // la suya.
  practitionerIds?: string[];
  isActive: boolean;
  isToday: boolean;
  isPast: boolean;
  onClick: () => void;
  className?: string;
  // En el calendario solo un día recibe el tabulador (ver OccupancyCalendar).
  tabIndex?: number;
}

// Un día del mes con su ocupación: fondo gris si se puede dar cita y un punto de color si tiene citas.
export function OccupancyDayButton({
  date,
  appointments,
  schedule,
  practitionerIds,
  isActive,
  isToday,
  isPast,
  onClick,
  className,
  tabIndex,
}: OccupancyDayButtonProps) {
  const count = appointments.filter((a) => a.status !== "cancelled").length;
  const occupancy = computeDayOccupancy(
    date,
    appointments,
    schedule,
    practitionerIds,
  );
  const isClosed = occupancy === "closed";
  // Hoy, pasada la última hora de consulta.
  const hasEnded = occupancy === "ended";
  // Un día pasado, cerrado o ya terminado no tiene hueco que ofrecer: sin
  // fondo y, si tuvo citas, con un punto gris que solo dice que las hay.
  const dot =
    isPast || occupancy === "closed" || occupancy === "ended"
      ? null
      : OCCUPANCY_DOTS[occupancy];
  const isBookable = dot !== null;
  const countLabel =
    count === 0 ? "Sin citas" : `${count} ${count === 1 ? "cita" : "citas"}`;
  const stateLabel = isClosed
    ? closedDayMessage(date, schedule, practitionerIds)
    : hasEnded && !isPast
      ? ENDED_DAY_LABEL
      : dot && count > 0
        ? dot.label
        : undefined;

  return (
    <button
      type="button"
      title={[countLabel, stateLabel].filter(Boolean).join(". ")}
      aria-label={[
        date.toLocaleDateString("es-ES", {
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
      tabIndex={tabIndex}
      onClick={onClick}
      className={cn(
        "relative flex h-12 w-full items-center justify-center rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
        isBookable
          ? "bg-muted font-semibold text-foreground hover:bg-secondary"
          : "text-muted-foreground hover:bg-muted",
        isToday && "font-bold ring-1 ring-inset ring-primary",
        isActive && "bg-primary text-primary-foreground hover:bg-primary",
        className,
      )}
    >
      {date.getDate()}
      {count > 0 && (
        <span
          aria-hidden="true"
          data-dot={dot ? occupancy : "none"}
          className={cn(
            "absolute bottom-1.5 size-1.5 rounded-full",
            dot
              ? isActive
                ? dot.onActive
                : dot.dot
              : isActive
                ? "bg-white"
                : "bg-muted-foreground/60",
          )}
        />
      )}
    </button>
  );
}

// La leyenda de los puntos.
export function OccupancyLegend() {
  return (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span>Días con citas:</span>
      {Object.values(OCCUPANCY_DOTS).map((item) => (
        <span key={item.label} className="flex items-center gap-2">
          <span className={cn("size-2 rounded-full", item.dot)} />
          {item.label}
        </span>
      ))}
    </div>
  );
}
