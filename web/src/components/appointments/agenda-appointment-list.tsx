"use client";

import { AppointmentList } from "@/components/appointments/appointment-list";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { groupByClinicDay } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import type { AgendaAppointment } from "@/lib/types";

const dayName = (dateKey: string) =>
  parseDateKey(dateKey).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

// Las citas guardadas, debajo del calendario: las del día activo o, si se
// pide, las de todo el mes visible, agrupadas por día. Ya llegan acotadas al
// profesional.
export function AgendaAppointmentList({
  dateKey,
  appointments,
  wholeMonth,
  onToggleWholeMonth,
  showPractitioner,
  tools,
  onOpen,
}: {
  dateKey: string;
  appointments: AgendaAppointment[];
  wholeMonth: boolean;
  onToggleWholeMonth: () => void;
  showPractitioner: boolean;
  tools: AppointmentTools;
  onOpen: (id: string) => void;
}) {
  const title = wholeMonth
    ? `Citas de ${parseDateKey(dateKey).toLocaleDateString("es-ES", { month: "long" })}`
    : `Citas del ${dayName(dateKey)}`;
  const activeCount = appointments.filter(
    (a) => a.status !== "cancelled",
  ).length;
  const days = [...groupByClinicDay(appointments)].sort(([a], [b]) =>
    a.localeCompare(b),
  );

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-(--card-spacing) py-3">
        <h2 className="text-base font-semibold">
          {title}{" "}
          <span className="font-normal text-muted-foreground">
            ({activeCount})
          </span>
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onToggleWholeMonth}
        >
          {wholeMonth ? "Ver solo el día marcado" : "Ver todo el mes"}
        </Button>
      </div>
      {days.length === 0 ? (
        <EmptyState
          className="p-(--card-spacing)"
          title={
            wholeMonth ? "No hay citas este mes." : "No hay citas este día."
          }
        />
      ) : (
        days.map(([day, dayAppointments]) => (
          <div key={day} className="border-b last:border-b-0">
            {wholeMonth && (
              <h3 className="bg-muted/50 px-(--card-spacing) py-2 text-sm font-medium first-letter:uppercase">
                {dayName(day)}
              </h3>
            )}
            <AppointmentList
              label={`Citas del ${dayName(day)}`}
              appointments={dayAppointments}
              tools={tools}
              showPractitioner={showPractitioner}
              onOpen={onOpen}
            />
          </div>
        ))
      )}
    </Card>
  );
}
