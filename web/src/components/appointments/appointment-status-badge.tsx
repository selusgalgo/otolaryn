import { Badge } from "@/components/ui/badge";
import { APPOINTMENT_STATUS_LABELS } from "@/lib/appointment-status";
import type { AppointmentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

// El color de cada estado, el mismo en la etiqueta y en la Agenda por horas.
// Solo llevan fondo los dos que piden atención ahora: quien espera y quien
// está dentro. Los demás se quedan en un punto de color, para que una lista
// larga no sea un arcoíris y esos dos salten a la vista.
const STATUS_COLORS: Record<
  AppointmentStatus,
  { dot: string; bar: string; soft?: string }
> = {
  scheduled: {
    dot: "border-2 border-muted-foreground",
    bar: "border-l-input",
  },
  confirmed: { dot: "bg-foreground", bar: "border-l-foreground" },
  arrived: {
    dot: "bg-warning-strong",
    bar: "border-l-warning-strong",
    soft: "bg-warning-soft",
  },
  in_consultation: {
    dot: "bg-primary",
    bar: "border-l-primary",
    soft: "bg-info-soft",
  },
  completed: { dot: "bg-success", bar: "border-l-success" },
  cancelled: { dot: "bg-destructive", bar: "border-l-destructive" },
  no_show: {
    dot: "border-2 border-destructive",
    bar: "border-l-destructive border-dashed",
  },
};

// El bloque de una cita en la Agenda por horas.
export function appointmentBlockClass(status: AppointmentStatus): string {
  const { bar, soft } = STATUS_COLORS[status];
  return cn(
    "border border-l-4 border-border text-foreground",
    bar,
    soft ?? "bg-card",
  );
}

export function AppointmentStatusBadge({
  status,
}: {
  status: AppointmentStatus;
}) {
  const { dot, soft } = STATUS_COLORS[status];
  return (
    <Badge
      data-status={status}
      className={cn(
        "gap-2 text-foreground",
        // El fondo sobresale a la izquierda para que los puntos queden
        // alineados en una lista.
        soft ? [soft, "-ml-2"] : "bg-transparent px-0",
      )}
    >
      <span aria-hidden className={cn("size-2 rounded-full", dot)} />
      {APPOINTMENT_STATUS_LABELS[status]}
    </Badge>
  );
}

// Una cita dada a propósito fuera de horario: se ve siempre junto al estado.
export function UrgentTag() {
  return <Badge tone="warning">Urgencia fuera de horario</Badge>;
}
