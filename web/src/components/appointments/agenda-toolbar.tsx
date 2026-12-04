"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { agendaHref } from "@/lib/agenda-period";

// «Hoy» e «Ir a la fecha» de la cabecera de la Agenda; las flechas de mes
// están en el propio calendario. Es de cliente porque el día activo cambia
// sin pasar por el servidor.
export function AgendaToolbar({
  todayKey,
  practitionerId,
}: {
  todayKey: string;
  practitionerId?: string;
}) {
  const activeKey = useAgendaAnchor(todayKey);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link href={agendaHref(todayKey, practitionerId)}>Hoy</Link>
      </Button>
      <form
        action="/appointments"
        method="get"
        className="flex items-center gap-2"
      >
        {practitionerId && (
          <input type="hidden" name="practitionerId" value={practitionerId} />
        )}
        <label htmlFor="agenda-date" className="sr-only">
          Ir a la fecha
        </label>
        <input
          id="agenda-date"
          key={activeKey}
          type="date"
          name="date"
          defaultValue={activeKey}
          className="h-8 rounded-md border bg-background px-2 text-sm"
        />
        <Button type="submit" variant="outline" size="sm">
          Ir
        </Button>
      </form>
    </div>
  );
}
