import { CalendarDaysIcon, ClockIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { OutsideScheduleNotice } from "@/components/appointments/outside-schedule-notice";
import { PageHeader } from "@/components/layout/page-header";
import { AbsencesList } from "@/components/settings/absences-list";
import { PractitionerSchedulesList } from "@/components/settings/practitioner-schedules-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { clinicDateInputValue } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type {
  AppointmentOutsideSchedule,
  AppUser,
  PractitionerSchedules,
  Schedule,
} from "@/lib/types";

// El horario, los turnos por fechas y las ausencias de una sola persona, con
// el mismo editor que Configuración. Solo administración (la API también lo
// exige).
export default async function UserSchedulePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const me = await getCurrentUser();
  if (me.role !== "admin") {
    redirect("/dashboard");
  }
  const { id } = await params;
  const [practitioners, schedule, schedules, outsideSchedule] =
    await Promise.all([
      // Los activos que pasan consulta: los mismos a los que se da cita.
      apiFetch<AppUser[]>("/users?bookable=true"),
      apiFetch<Schedule>("/settings/schedule"),
      apiFetch<PractitionerSchedules>("/settings/practitioner-schedules"),
      // Las que quedan fuera al cambiar su horario, sus turnos o sus ausencias.
      apiFetch<AppointmentOutsideSchedule[]>("/appointments/outside-schedule"),
    ]);
  const user = practitioners.find((u) => u.id === id);
  if (!user) notFound();
  const practitioner = {
    id: user.id,
    name: withHonorific(`${user.firstName} ${user.lastName}`, user.honorific),
  };
  const todayKey = clinicDateInputValue(new Date().toISOString());

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Horario de ${practitioner.name}`}
        back={{ href: "/users", label: "Volver a Usuarios" }}
        description={
          <Link
            href="/appointments/roster"
            className="text-sm font-medium underline"
          >
            Ver el cuadrante del mes
          </Link>
        }
      />
      <OutsideScheduleNotice
        appointments={outsideSchedule}
        practitionerId={user.id}
      />
      <Card>
        <CardHeader>
          <CardTitle icon={ClockIcon} accent="sky" className="text-base">
            Horario y turnos por fechas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <PractitionerSchedulesList
            practitioners={[practitioner]}
            schedules={schedules.practitioners}
            periods={schedules.periods}
            clinicDays={schedule.days}
            todayKey={todayKey}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle icon={CalendarDaysIcon} accent="sky" className="text-base">
            Vacaciones y ausencias
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AbsencesList
            practitioners={[practitioner]}
            absences={schedules.absences.filter(
              (a) => a.practitionerId === user.id,
            )}
            todayKey={todayKey}
            fixedPractitioner={practitioner}
          />
        </CardContent>
      </Card>
    </div>
  );
}
