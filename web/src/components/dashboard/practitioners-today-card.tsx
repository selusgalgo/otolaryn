import { UserGroupIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <Card>
      <CardHeader>
        <CardTitle icon={UserGroupIcon} accent="blue">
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
              <li
                key={day.practitioner.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{day.practitioner.label}</p>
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
                <Link
                  href={agendaHref(todayKey, day.practitioner.id, "day")}
                  aria-label={`Ver la agenda de ${day.practitioner.label}`}
                  className="flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
                >
                  Ver agenda
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
