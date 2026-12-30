"use client";

import { ClockIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import Link from "next/link";
import { BookSlotDialog } from "@/components/appointments/book-slot-dialog";
import { Button } from "@/components/ui/button";
import { HomeCard } from "@/components/dashboard/home-card";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { agendaHref } from "@/lib/agenda-period";
import { bookingAt } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import type { FreeSlot } from "@/lib/home-day";
import type { OccupancyAppointment } from "@/lib/occupancy";
import type { AppointmentType, Schedule } from "@/lib/types";

// Para quien llama y quiere «lo primero que haya»: la hora y con quién. Al
// pulsar solo falta el paciente.
export function FreeSlotsCard({
  next,
  todayKey,
  appointments,
  schedule,
  defaultDurationMinutes,
  durationOptions,
  appointmentTypes,
}: {
  // Las del primer día que tenga alguna; null: ninguna en los próximos días.
  next: { dateKey: string; slots: FreeSlot[] } | null;
  todayKey: string;
  // Las de ese día.
  appointments: OccupancyAppointment[];
  schedule: Schedule;
  defaultDurationMinutes: number;
  durationOptions: number[];
  appointmentTypes: AppointmentType[];
}) {
  // Con las citas de cuando se pulsó: al guardar, esa hora deja de estar libre
  // y el diálogo tiene que seguir ahí para confirmarlo.
  const [slot, setSlot] = useState<{
    time: string;
    agenda: Parameters<typeof bookingAt>[0];
  } | null>(null);
  const booking =
    slot && bookingAt(slot.agenda, slot.time, defaultDurationMinutes);
  return (
    <HomeCard>
      <CardHeader>
        <CardTitle icon={ClockIcon} accent="sky">
          <h2 className="text-base">Próximos huecos</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div>
          {next && (
            <p className="text-sm text-muted-foreground first-letter:uppercase">
              {next.dateKey === todayKey
                ? "Hoy"
                : parseDateKey(next.dateKey).toLocaleDateString("es-ES", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
            </p>
          )}
        </div>
        {next ? (
          <ul className="divide-y">
            {next.slots.map(({ time, practitioner }) => (
              <li
                key={`${time}-${practitioner?.id}`}
                className="flex items-center gap-3 py-2 text-sm"
              >
                <span className="font-semibold tabular-nums">{time}</span>
                <span className="min-w-0 flex-1 truncate">
                  {practitioner?.label}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Dar cita a las ${time}${practitioner ? ` con ${practitioner.label}` : ""}`}
                  onClick={() =>
                    setSlot({
                      time,
                      agenda: {
                        dateKey: next.dateKey,
                        appointments,
                        schedule,
                        practitioners: practitioner && [practitioner],
                      },
                    })
                  }
                  className="h-11 sm:h-8"
                >
                  Dar cita
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No quedan huecos en los próximos 7 días.
          </p>
        )}
        <Link
          href={agendaHref(
            next?.dateKey ?? todayKey,
            undefined,
            next ? "day" : "month",
          )}
          className="inline-block text-sm font-medium underline"
        >
          {next ? "Ver el día en la Agenda" : "Buscar en la Agenda"}
        </Link>
      </CardContent>
      {slot && booking && (
        <BookSlotDialog
          booking={booking}
          choices={{
            appointmentTypes,
            durationOptions,
            bookingFor: (minutes, type) =>
              bookingAt(slot.agenda, slot.time, minutes, type),
          }}
          onClose={() => setSlot(null)}
        />
      )}
    </HomeCard>
  );
}
