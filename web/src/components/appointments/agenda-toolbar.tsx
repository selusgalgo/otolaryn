"use client";

import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { AgendaViewSwitch } from "@/components/appointments/agenda-view-switch";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { periodHref, shiftAnchor, type AgendaView } from "@/lib/agenda-period";

const PERIOD_LABELS = {
  day: ["Día anterior", "Día siguiente"],
  week: ["Semana anterior", "Semana siguiente"],
  month: ["Mes anterior", "Mes siguiente"],
} as const;

// Vista, flechas, «Hoy» e «Ir a la fecha» de la cabecera de la Agenda. Es de
// cliente porque en Mes el día activo cambia sin pasar por el servidor: los
// enlaces se construyen con el día de la URL de ahora.
export function AgendaToolbar({
  view,
  todayKey,
  practitionerId,
}: {
  view: AgendaView;
  todayKey: string;
  practitionerId?: string;
}) {
  const anchor = useAgendaAnchor(view, todayKey);
  const [previousLabel, nextLabel] = PERIOD_LABELS[view];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-2">
      <AgendaViewSwitch
        view={view}
        hrefs={{
          day: periodHref("day", anchor, practitionerId),
          week: periodHref("week", anchor, practitionerId),
          month: periodHref("month", anchor, practitionerId),
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon-sm" asChild>
          <Link
            href={periodHref(
              view,
              shiftAnchor(view, anchor, -1),
              practitionerId,
            )}
            aria-label={previousLabel}
          >
            <ChevronLeftIcon />
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href={periodHref(view, todayKey, practitionerId)}>Hoy</Link>
        </Button>
        <Button variant="outline" size="icon-sm" asChild>
          <Link
            href={periodHref(
              view,
              shiftAnchor(view, anchor, 1),
              practitionerId,
            )}
            aria-label={nextLabel}
          >
            <ChevronRightIcon />
          </Link>
        </Button>

        <form
          action="/appointments"
          method="get"
          className="flex items-center gap-2"
        >
          <input type="hidden" name="view" value={view} />
          {practitionerId && (
            <input type="hidden" name="practitionerId" value={practitionerId} />
          )}
          <label htmlFor="agenda-date" className="sr-only">
            Ir a la fecha
          </label>
          <input
            id="agenda-date"
            key={anchor}
            type="date"
            name="date"
            defaultValue={anchor}
            className="h-8 rounded-md border bg-background px-2 text-sm"
          />
          <Button type="submit" variant="outline" size="sm">
            Ir
          </Button>
        </form>
      </div>
    </div>
  );
}
