import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AppointmentPeriodView,
  type PeriodAppointment,
} from "@/components/appointments/appointment-period-view";
import { AgendaToolbar } from "@/components/appointments/agenda-toolbar";
import { MonthNewAppointmentButton } from "@/components/appointments/month-new-appointment-button";
import { OccupancyCalendar } from "@/components/appointments/occupancy-calendar";
import { apiFetch } from "@/lib/api";
import {
  addDays,
  isDateKey,
  rangeForView,
  resolveAnchor,
  startOfWeek,
  type AgendaView,
} from "@/lib/agenda-period";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { getCurrentUser } from "@/lib/auth";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue, clinicLocalToUtcIso } from "@/lib/clinic-time";
import { getPractitionerOptions } from "@/lib/practitioners";
import type { Schedule } from "@/lib/types";

function formatPeriodLabel(view: AgendaView, from: string, to: string): string {
  if (view === "day") {
    const value = parseDateKey(from).toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  if (view === "week") {
    const start = parseDateKey(from);
    const end = parseDateKey(to);
    const startMonth = start.toLocaleDateString("es-ES", { month: "short" });
    const endMonth = end.toLocaleDateString("es-ES", { month: "short" });
    if (
      start.getFullYear() === end.getFullYear() &&
      start.getMonth() === end.getMonth()
    ) {
      return (
        start.getDate() +
        "–" +
        end.getDate() +
        " " +
        endMonth +
        " " +
        end.getFullYear()
      );
    }
    if (start.getFullYear() === end.getFullYear()) {
      return (
        start.getDate() +
        " " +
        startMonth +
        " – " +
        end.getDate() +
        " " +
        endMonth +
        " " +
        end.getFullYear()
      );
    }
    return (
      start.toLocaleDateString("es-ES", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }) +
      " – " +
      end.toLocaleDateString("es-ES", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    );
  }

  return parseDateKey(from).toLocaleDateString("es-ES", {
    month: "long",
    year: "numeric",
  });
}

function periodStartIso(dateKey: string): string {
  return clinicLocalToUtcIso(dateKey, "00:00");
}

function periodEndIso(dateKey: string): string {
  const end = new Date(clinicLocalToUtcIso(dateKey, "23:59"));
  end.setUTCSeconds(59, 999);
  return end.toISOString();
}

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    date?: string;
    view?: string;
    practitionerId?: string;
  }>;
}) {
  const me = await getCurrentUser();
  const whatsappEnabled = (
    await apiFetch<{ enabled: boolean }>("/whatsapp-booking/feature-status")
  ).enabled;
  const whatsapp =
    whatsappEnabled && (me.role === "admin" || me.role === "recepcion")
      ? await apiFetch<{ count: number }>("/whatsapp-booking/activity/unread")
      : null;
  if (me.role === "profesional" && !me.agendaAccess) {
    redirect("/dashboard");
  }
  const profile = await apiFetch<{ agendaView: AgendaView }>("/account");

  const params = await searchParams;
  const todayKey = clinicDateInputValue(new Date().toISOString());
  const fromParam = isDateKey(params.from) ? params.from : undefined;
  const toParam = isDateKey(params.to) ? params.to : undefined;
  const validView =
    params.view === "day" || params.view === "week" || params.view === "month"
      ? params.view
      : undefined;
  const view: AgendaView =
    validView ??
    (fromParam && toParam
      ? fromParam === toParam
        ? "day"
        : "month"
      : (profile.agendaView ?? "month"));
  // En Mes es el día activo (nunca falta); en Día y Semana, el día o la
  // semana que se ve.
  const anchorKey = resolveAnchor(
    view,
    { date: params.date, from: params.from },
    todayKey,
  );
  const { from, to } = rangeForView(view, anchorKey);
  const practitionerId = params.practitionerId;

  const [appointments, [schedule, practitioners]] = await Promise.all([
    // Mes trae las citas de todos los profesionales (los puntos de
    // disponibilidad de cada uno las necesitan) y filtra más abajo; Día y
    // Semana piden ya las del filtro.
    fetchAllAppointments(
      periodStartIso(from),
      periodEndIso(to),
      view === "month" ? undefined : practitionerId,
    ),
    Promise.all([
      apiFetch<Schedule>("/settings/schedule"),
      getPractitionerOptions(),
    ]),
  ]);
  const periodAppointments: PeriodAppointment[] = appointments.map(
    (appointment) => ({
      id: appointment.id,
      patientName: appointment.patientName ?? "Paciente",
      scheduledAt: appointment.scheduledAt,
      durationMinutes: appointment.durationMinutes,
      status: appointment.status,
      practitionerId: appointment.practitionerId,
      practitionerName: appointment.practitionerName,
      practitionerHonorific: appointment.practitionerHonorific,
    }),
  );

  const weekStart = startOfWeek(anchorKey);
  const weekDateKeys = Array.from({ length: 7 }, (_, index) =>
    addDays(weekStart, index),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">Agenda</h1>
          {whatsapp && (
            <Link
              href="/appointments/whatsapp"
              className="text-sm font-medium underline"
            >
              Actividad de WhatsApp
              {whatsapp.count > 0 ? ` · ${whatsapp.count} sin leer` : ""}
            </Link>
          )}
        </div>
        {view === "month" && (
          <MonthNewAppointmentButton
            todayKey={todayKey}
            schedule={schedule}
            practitioners={practitioners}
            practitionerId={practitionerId}
          />
        )}
      </div>

      <AgendaToolbar
        view={view}
        todayKey={todayKey}
        practitionerId={practitionerId}
      />

      {view === "month" ? (
        <OccupancyCalendar
          year={parseDateKey(from).getFullYear()}
          month={parseDateKey(from).getMonth()}
          appointments={
            practitionerId
              ? appointments.filter((a) => a.practitionerId === practitionerId)
              : appointments
          }
          allAppointments={appointments}
          schedule={schedule}
          practitioners={practitioners}
          practitionerId={practitionerId}
          canDelete={me.role === "admin" || me.role === "recepcion"}
        />
      ) : (
        <AppointmentPeriodView
          view={view}
          dateKey={anchorKey}
          todayKey={todayKey}
          periodLabel={formatPeriodLabel(view, from, to)}
          weekDateKeys={weekDateKeys}
          appointments={periodAppointments}
          schedule={schedule}
          practitioners={practitioners}
          practitionerId={practitionerId}
        />
      )}
    </div>
  );
}
