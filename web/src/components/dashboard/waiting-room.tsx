"use client";

import { Card } from "@/components/ui/card";
import { useState } from "react";
import { AppointmentList } from "@/components/appointments/appointment-list";
import { useAppointmentPanel } from "@/components/appointments/appointment-panel";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  TODAY_PATIENTS_ID,
  waitingGroup,
  type WaitingGroup,
} from "@/lib/home-day";
import type { AgendaAppointment } from "@/lib/types";
import { cn } from "@/lib/utils";

const GROUPS: { key: WaitingGroup; label: string }[] = [
  { key: "expected", label: "Por llegar" },
  { key: "waiting", label: "Esperando" },
  { key: "inside", label: "En consulta" },
  { key: "done", label: "Atendidos" },
];

// Los pacientes de hoy de toda la clínica, con la sala de espera en cuatro
// números. Cada número enseña solo a los suyos.
export function WaitingRoom({
  appointments,
  tools,
}: {
  appointments: AgendaAppointment[];
  tools: AppointmentTools;
}) {
  const [filter, setFilter] = useState<WaitingGroup | null>(null);
  const { open, panel } = useAppointmentPanel(appointments, tools);
  const shown = filter
    ? appointments.filter((a) => waitingGroup(a.status) === filter)
    : appointments;
  return (
    <Card
      id={TODAY_PATIENTS_ID}
      className="scroll-mt-4 gap-0 overflow-hidden py-0"
    >
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-(--card-spacing) py-3">
        <h2 className="text-base font-semibold">Pacientes de hoy</h2>
        {filter && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setFilter(null)}
          >
            Ver todos
          </Button>
        )}
      </div>
      {appointments.length === 0 ? (
        <EmptyState className="p-(--card-spacing)" title="Hoy no hay citas." />
      ) : (
        <>
          <div
            role="group"
            aria-label="Filtrar los pacientes de hoy"
            className="grid grid-cols-4 divide-x border-b"
          >
            {GROUPS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(filter === key ? null : key)}
                className={cn(
                  "min-h-14 px-1 py-2 text-center text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:text-sm",
                  filter === key
                    ? "bg-primary-tint text-primary"
                    : "text-muted-foreground hover:bg-muted/50",
                )}
              >
                <span
                  className={cn(
                    "block text-xl font-semibold tabular-nums",
                    filter !== key && "text-foreground",
                  )}
                >
                  {
                    appointments.filter((a) => waitingGroup(a.status) === key)
                      .length
                  }
                </span>{" "}
                {label}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <EmptyState
              className="p-(--card-spacing)"
              title="Nadie ahora mismo."
            />
          ) : (
            <AppointmentList
              label="Citas de hoy"
              appointments={shown}
              tools={tools}
              showPractitioner
              onOpen={open}
            />
          )}
        </>
      )}
      {panel}
    </Card>
  );
}
