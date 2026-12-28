import Link from "next/link";
import {
  clinicDateInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { AppointmentOutsideSchedule } from "@/lib/types";
import { NoticeDetails } from "@/components/ui/notice";
import { cn } from "@/lib/utils";

const REASONS: Record<AppointmentOutsideSchedule["reason"], string> = {
  "practitioner-hours": "no pasa consulta a esa hora",
  absence: "está ausente",
  closure: "la clínica está cerrada",
};

// Cambiar un horario o apuntar unas vacaciones no mueve las citas que ya
// estaban dadas: se quedan donde están y aquí se dice cuáles hay que recolocar.
// Con `practitionerId` (la página de un profesional) solo cuenta las suyas.
export function OutsideScheduleNotice({
  appointments: all,
  practitionerId,
}: {
  appointments: AppointmentOutsideSchedule[];
  practitionerId?: string;
}) {
  const appointments = practitionerId
    ? all.filter((a) => a.practitionerId === practitionerId)
    : all;
  if (appointments.length === 0) return null;
  return (
    <NoticeDetails
      tone="warning"
      title={
        appointments.length === 1
          ? "Hay 1 cita por recolocar"
          : `Hay ${appointments.length} citas por recolocar`
      }
    >
      <OutsideScheduleList
        appointments={appointments}
        listClassName="max-h-64 overflow-y-auto"
      />
    </NoticeDetails>
  );
}

// La misma lista, también en lo pendiente de Inicio.
export function OutsideScheduleList({
  appointments,
  listClassName,
}: {
  appointments: AppointmentOutsideSchedule[];
  listClassName?: string;
}) {
  return (
    <>
      <p>
        Se dieron antes de cambiar un horario o de apuntar una ausencia. Siguen
        en la Agenda hasta que las cambies de hora o las canceles.
      </p>
      <ul className={cn("mt-2 space-y-2", listClassName)}>
        {appointments.map((a) => (
          <li key={a.id}>
            <Link
              // La página de la cita no abre si el paciente está de baja; desde
              // su día en la Agenda sí se puede cancelar.
              href={
                a.patientName
                  ? `/appointments/${a.id}`
                  : `/appointments?date=${clinicDateInputValue(a.scheduledAt)}`
              }
              className="font-medium underline"
            >
              {formatInClinicTimeZone(a.scheduledAt, {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
              {" · "}
              {a.patientName ?? "Paciente dado de baja"}
            </Link>
            {" — "}
            {a.practitionerName && a.reason !== "closure"
              ? `${withHonorific(a.practitionerName, a.practitionerHonorific)} `
              : ""}
            {REASONS[a.reason]}
          </li>
        ))}
      </ul>
    </>
  );
}
