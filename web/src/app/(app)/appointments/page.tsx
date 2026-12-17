import Link from "next/link";
import { redirect } from "next/navigation";
import { MonthAgenda } from "@/components/appointments/month-agenda";
import { OutsideScheduleNotice } from "@/components/appointments/outside-schedule-notice";
import { UnclosedAppointmentsNotice } from "@/components/appointments/unclosed-appointments-notice";
import {
  fetchAppointmentDefaults,
  fetchAppointmentTypes,
} from "@/lib/appointment-defaults";
import { apiFetch } from "@/lib/api";
import { monthRange, resolveActiveDay } from "@/lib/agenda-period";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { getCurrentUser } from "@/lib/auth";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue, clinicLocalToUtcIso } from "@/lib/clinic-time";
import { getPractitionerOptions } from "@/lib/practitioners";
import type {
  AppointmentOutsideSchedule,
  Schedule,
  UnclosedAppointments,
} from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";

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
  const managesAgenda = me.role === "admin" || me.role === "recepcion";
  const whatsappEnabled = (
    await apiFetch<{ enabled: boolean }>("/whatsapp-booking/feature-status")
  ).enabled;
  const whatsapp =
    whatsappEnabled && managesAgenda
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

  const [
    appointments,
    schedule,
    practitioners,
    appointmentDefaults,
    outsideSchedule,
    unclosed,
    appointmentTypes,
  ] = await Promise.all([
    fetchAllAppointments(periodStartIso(from), periodEndIso(to)),
    apiFetch<Schedule>("/settings/schedule"),
    getPractitionerOptions(),
    fetchAppointmentDefaults(),
    managesAgenda
      ? apiFetch<AppointmentOutsideSchedule[]>("/appointments/outside-schedule")
      : [],
    apiFetch<UnclosedAppointments>("/appointments/unclosed"),
    fetchAppointmentTypes(),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Agenda"
        description={
          whatsapp && (
            <Link
              href="/appointments/whatsapp"
              className="text-sm font-medium underline"
            >
              Actividad de WhatsApp
              {whatsapp.count > 0 ? ` · ${whatsapp.count} sin leer` : ""}
            </Link>
          )
        }
      />

      <OutsideScheduleNotice appointments={outsideSchedule} />
      <UnclosedAppointmentsNotice unclosed={unclosed} />

      <MonthAgenda
        year={monthStart.getFullYear()}
        month={monthStart.getMonth()}
        appointments={appointments}
        schedule={schedule}
        practitioners={practitioners}
        practitionerId={practitionerId}
        defaultDurationMinutes={appointmentDefaults.defaultDurationMinutes}
        durationOptions={appointmentDefaults.durationOptions}
        appointmentTypes={appointmentTypes}
        todayKey={todayKey}
        canDelete={managesAgenda}
        canStartConsultation={me.role !== "recepcion"}
      />
    </div>
  );
}
