import { ChevronRightIcon, UserIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { HomeCard, TintIcon } from "@/components/dashboard/home-card";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { agendaHref } from "@/lib/agenda-period";
import { parseDateKey } from "@/lib/calendar-grid";
import type { PractitionerDay } from "@/lib/home-day";

function hoursLine(day: PractitionerDay, todayKey: string): string {
  if (!day.hours) {
    if (!day.absentUntil) return "Hoy no pasa consulta";
    return day.absentUntil === todayKey
      ? "Hoy está ausente"
      : `Ausente hasta el ${parseDateKey(day.absentUntil).toLocaleDateString(
          "es-ES",
          { day: "numeric", month: "long" },
        )}`;
  }
  return [
    day.hours,
    day.partialAbsence,
    day.firstSlot ? `primer hueco a las ${day.firstSlot}` : "sin huecos hoy",
  ]
    .filter(Boolean)
    .join(" · ");
}

// Quién trabaja hoy, quién falta y cómo va la agenda de cada uno.
export function PractitionersTodayCard({
  days,
  todayKey,
}: {
  days: PractitionerDay[];
  todayKey: string;
}) {
  return (
    <HomeCard>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base">Profesionales hoy</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {days.length === 0 ? (
          <EmptyState
            title="Todavía no pasa consulta nadie."
            action={
              <Link
                href="/users"
                className="font-medium text-foreground underline"
              >
                Añadir un profesional en Usuarios
              </Link>
            }
          />
        ) : (
          <ul aria-label="Profesionales hoy" className="divide-y">
            {days.map((day) => (
              // Toda la fila lleva a su agenda: el enlace es el nombre y un
              // pseudo-elemento lo extiende a la fila, así lo demás se sigue
              // leyendo como texto.
              <li key={day.practitioner.id}>
                <div className="relative -mx-2 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-2 py-3 text-sm transition-colors hover:bg-muted/50">
                  <TintIcon icon={UserIcon} tint="blue" />
                  <div className="min-w-0 flex-1 basis-48">
                    <Link
                      href={agendaHref(todayKey, day.practitioner.id, "day")}
                      aria-label={`Ver la agenda de ${day.practitioner.label}`}
                      className="font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                      {day.practitioner.label}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {hoursLine(day, todayKey)}
                    </p>
                  </div>
                  {(day.hours || day.total > 0) && (
                    <div className="w-32 space-y-1 text-xs text-muted-foreground">
                      <Progress
                        value={day.done}
                        max={day.total}
                        aria-label={`Pacientes atendidos por ${day.practitioner.label}`}
                      />
                      <p>
                        {day.total === 0
                          ? "Sin citas hoy"
                          : `${day.done} de ${day.total} atendidos`}
                      </p>
                    </div>
                  )}
                  <ChevronRightIcon
                    aria-hidden
                    className="size-5 shrink-0 text-muted-foreground"
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </HomeCard>
  );
}
