"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { saveAgendaViewAction } from "@/lib/actions/account";
import { agendaHref, type AgendaView } from "@/lib/agenda-period";
import { cn } from "@/lib/utils";

const VIEWS: { view: AgendaView; label: string }[] = [
  { view: "month", label: "Mes" },
  { view: "week", label: "Semana" },
  { view: "day", label: "Día" },
];

// Mes, semana o día, sobre el mismo día y profesional. La elegida se recuerda
// para la próxima vez que se entre en la Agenda.
export function AgendaViewSwitch({
  current,
  todayKey,
}: {
  current: AgendaView;
  todayKey: string;
}) {
  // El día activo puede haber cambiado sin pasar por el servidor (vista Mes).
  const activeKey = useAgendaAnchor(todayKey);
  const practitionerId = useSearchParams().get("practitionerId") || undefined;
  return (
    <nav aria-label="Vista de la agenda">
      <ul className="inline-flex rounded-lg border bg-background p-1">
        {VIEWS.map(({ view, label }) => (
          <li key={view}>
            <Link
              href={agendaHref(activeKey, practitionerId, view)}
              aria-current={view === current ? "page" : undefined}
              onClick={() => {
                void saveAgendaViewAction(view);
              }}
              className={cn(
                "inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === current
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
