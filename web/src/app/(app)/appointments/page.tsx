import Link from "next/link";
import { redirect } from "next/navigation";
import { AgendaToolbar } from "@/components/appointments/agenda-toolbar";
import { MonthAgenda } from "@/components/appointments/month-agenda";
import { MonthNewAppointmentButton } from "@/components/appointments/month-new-appointment-button";
import { getAppointmentDefaultDurationAction } from "@/lib/actions/appointments";
import { apiFetch } from "@/lib/api";
import { monthRange, resolveActiveDay } from "@/lib/agenda-period";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { getCurrentUser } from "@/lib/auth";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue, clinicLocalToUtcIso } from "@/lib/clinic-time";
import { getPractitionerOptions } from "@/lib/practitioners";
import type { Schedule } from "@/lib/types";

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
    date?: string;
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

  const params = await searchParams;
  const todayKey = clinicDateInputValue(new Date().toISOString());
  const { from, to } = monthRange(resolveActiveDay(params, todayKey));
  const monthStart = parseDateKey(from);
  // "" (un filtro vacío en la URL) es lo mismo que no filtrar.
  const practitionerId = params.practitionerId || undefined;

  const [appointments, schedule, practitioners, defaultDurationMinutes] =
    await Promise.all([
      fetchAllAppointments(periodStartIso(from), periodEndIso(to)),
      apiFetch<Schedule>("/settings/schedule"),
      getPractitionerOptions(),
      getAppointmentDefaultDurationAction(),
    ]);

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
        <div className="flex flex-wrap items-center gap-2">
          <AgendaToolbar todayKey={todayKey} practitionerId={practitionerId} />
          <MonthNewAppointmentButton
            todayKey={todayKey}
            schedule={schedule}
            practitioners={practitioners}
            practitionerId={practitionerId}
          />
        </div>
      </div>

      <MonthAgenda
        year={monthStart.getFullYear()}
        month={monthStart.getMonth()}
        appointments={appointments}
        schedule={schedule}
        practitioners={practitioners}
        practitionerId={practitionerId}
        defaultDurationMinutes={defaultDurationMinutes}
        todayKey={todayKey}
        canDelete={me.role === "admin" || me.role === "recepcion"}
      />
    </div>
  );
}
