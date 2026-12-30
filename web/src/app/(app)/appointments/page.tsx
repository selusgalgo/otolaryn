import Link from "next/link";
import { redirect } from "next/navigation";
import { AgendaNewAppointment } from "@/components/appointments/agenda-new-appointment";
import { AgendaViewSwitch } from "@/components/appointments/agenda-view-switch";
import { MonthAgenda } from "@/components/appointments/month-agenda";
import { TimeAgenda } from "@/components/appointments/time-agenda";
import { OutsideScheduleNotice } from "@/components/appointments/outside-schedule-notice";
import { UnclosedAppointmentsNotice } from "@/components/appointments/unclosed-appointments-notice";
import {
  fetchAppointmentDefaults,
  fetchAppointmentTypes,
} from "@/lib/appointment-defaults";
import { apiFetch } from "@/lib/api";
import {
  isAgendaView,
  monthRange,
  resolveActiveDay,
  weekDays,
  type AgendaView,
} from "@/lib/agenda-period";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { agendaViewer } from "@/lib/appointment-next-step";
import { getCurrentUser } from "@/lib/auth";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue, clinicLocalToUtcIso } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import { decodeJwtClaims } from "@/lib/jwt";
import { getSessionToken } from "@/lib/session";
import { getPractitionerOptions } from "@/lib/practitioners";
import type {
  AccountProfile,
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
    view?: string;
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
  // La de la URL. Al entrar en la Agenda sin día (desde el menú), la que se
  // dejó elegida la última vez; los enlaces de dentro siempre llevan el día,
  // y sin vista son del mes.
  const view: AgendaView = isAgendaView(params.view)
    ? params.view
    : params.date || params.from
      ? "month"
      : await apiFetch<AccountProfile>("/account").then(
          (profile) =>
            isAgendaView(profile.agendaView) ? profile.agendaView : "month",
          () => "month" as const,
        );
  const activeKey = resolveActiveDay(params, todayKey);
  const week = weekDays(activeKey);
  const { from, to } =
    view === "month"
      ? monthRange(activeKey)
      : view === "week"
        ? { from: week[0], to: week[6] }
        : { from: activeKey, to: activeKey };
  const monthStart = parseDateKey(monthRange(activeKey).from);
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
    // Desde el primer día que se ve: así un festivo o una ausencia ya pasados
    // también salen en su sitio.
    apiFetch<Schedule>(`/settings/schedule?from=${from}`),
    getPractitionerOptions(),
    fetchAppointmentDefaults(),
    managesAgenda
      ? apiFetch<AppointmentOutsideSchedule[]>("/appointments/outside-schedule")
      : [],
    apiFetch<UnclosedAppointments>("/appointments/unclosed"),
    fetchAppointmentTypes(),
  ]);

  const viewer = agendaViewer(
    me.role,
    decodeJwtClaims(await getSessionToken())?.sub,
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Agenda"
        description={
          managesAgenda && (
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              <Link
                href="/appointments/roster"
                className="text-sm font-medium underline"
              >
                Cuadrante de profesionales
              </Link>
              {whatsapp && (
                <Link
                  href="/appointments/whatsapp"
                  className="text-sm font-medium underline"
                >
                  Actividad de WhatsApp
                  {whatsapp.count > 0 ? ` · ${whatsapp.count} sin leer` : ""}
                </Link>
              )}
            </span>
          )
        }
        actions={
          <>
            <AgendaViewSwitch current={view} todayKey={todayKey} />
            <AgendaNewAppointment
              practitioners={practitioners}
              todayKey={todayKey}
            />
          </>
        }
      />

      <OutsideScheduleNotice appointments={outsideSchedule} />
      <UnclosedAppointmentsNotice unclosed={unclosed} />

      {view === "month" ? (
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
          viewer={viewer}
        />
      ) : (
        <TimeAgenda
          view={view}
          activeKey={activeKey}
          appointments={appointments}
          schedule={schedule}
          practitioners={practitioners}
          practitionerId={practitionerId}
          ownLabel={withHonorific(
            `${me.firstName} ${me.lastName}`,
            me.honorific,
          )}
          todayKey={todayKey}
          viewer={viewer}
          defaultDurationMinutes={appointmentDefaults.defaultDurationMinutes}
          durationOptions={appointmentDefaults.durationOptions}
          appointmentTypes={appointmentTypes}
        />
      )}
    </div>
  );
}
