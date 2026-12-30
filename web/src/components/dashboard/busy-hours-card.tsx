import { HomeCard } from "@/components/dashboard/home-card";
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { BUSY_HOURS_WEEKS, peakText, type BusyHours } from "@/lib/busy-hours";
import { cn } from "@/lib/utils";

const TITLE = "Horas con más citas";
// Siempre a la vista: qué se cuenta y de cuándo.
const LEGEND = `Citas por hora de inicio, últimas ${BUSY_HOURS_WEEKS} semanas`;

// Cuántas barras caben con su hora debajo en la columna estrecha.
const MAX_LABELS = 10;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <HomeCard>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base">{TITLE}</h2>
        </CardTitle>
        <CardDescription>{LEGEND}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">{children}</CardContent>
    </HomeCard>
  );
}

// Cuándo se llena la agenda, en una barra por hora. Mide las citas dadas, que
// dependen del horario de la clínica: no es «lo que piden los pacientes».
export function BusyHoursCard({
  data,
  own = false,
  closedBookings = 0,
}: {
  data: BusyHours;
  // Solo las citas de quien lo mira.
  own?: boolean;
  // Reservas por WhatsApp hechas con la clínica cerrada, en el mismo periodo.
  closedBookings?: number;
}) {
  const max = Math.max(1, ...data.hours.map((h) => h.count));
  // Con muchas horas las etiquetas no caben: se rotula una sí y otra no,
  // contando desde la hora punta para que ella siempre lleve la suya. La hora
  // de cada barra sigue estando en su texto.
  const everyOther = data.hours.length > MAX_LABELS;
  const peakIndex = data.hours.findIndex((h) => h.hour === data.peak?.hour);
  return (
    <Shell>
      {data.peak ? (
        <>
          <p>
            La hora con más citas es{" "}
            <span className="font-semibold">{peakText(data.peak)}</span>.
            {own && " Solo cuentan tus citas."}
          </p>
          <ul
            aria-label="Citas por hora de inicio"
            className="flex h-32 items-stretch gap-1"
          >
            {data.hours.map(({ hour, count }, index) => (
              <li key={hour} className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="sr-only">
                  {hour}:00, {count === 1 ? "1 cita" : `${count} citas`}
                </span>
                <span aria-hidden className="flex min-h-0 flex-1 items-end">
                  <span
                    data-peak={hour === data.peak?.hour || undefined}
                    className={cn(
                      "block min-h-1 w-full rounded-sm",
                      hour === data.peak?.hour
                        ? "bg-tint-blue-ink"
                        : "bg-tint-blue-ink/25",
                    )}
                    style={{ height: `${(count / max) * 100}%` }}
                  />
                </span>
                <span
                  aria-hidden
                  className="text-center text-xs text-muted-foreground tabular-nums"
                >
                  {everyOther && (index - peakIndex) % 2 !== 0
                    ? "\u00a0"
                    : hour}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground">
          Aún hay pocas citas para mostrar un patrón
        </p>
      )}
      {closedBookings > 0 && (
        <p className="border-t pt-4">
          <span className="font-semibold tabular-nums">{closedBookings}</span>{" "}
          {closedBookings === 1
            ? "reserva por WhatsApp hecha"
            : "reservas por WhatsApp hechas"}{" "}
          con la clínica cerrada, últimas {BUSY_HOURS_WEEKS} semanas
        </p>
      )}
    </Shell>
  );
}

// Mientras llegan las citas de las últimas semanas.
export function BusyHoursSkeleton() {
  return (
    <Shell>
      <p className="sr-only" role="status">
        Cargando las horas con más citas…
      </p>
      <div aria-hidden className="h-32 animate-pulse rounded-lg bg-muted" />
    </Shell>
  );
}
