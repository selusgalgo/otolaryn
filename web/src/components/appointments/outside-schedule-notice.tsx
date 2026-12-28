import { AttentionTable } from "@/components/appointments/attention-table";
import { RelocateActions } from "@/components/appointments/relocate-actions";
import type { AppointmentOutsideSchedule } from "@/lib/types";
import { NoticeDetails } from "@/components/ui/notice";

const REASONS: Record<AppointmentOutsideSchedule["reason"], string> = {
  "practitioner-hours": "Fuera de su horario",
  absence: "Profesional ausente",
  closure: "Clínica cerrada",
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
        listClassName="max-h-96 overflow-y-auto"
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
      <AttentionTable
        label="Citas por recolocar"
        appointments={appointments}
        className={listClassName}
        detail={(a) => REASONS[a.reason]}
        actions={(a) => (
          <RelocateActions
            appointmentId={a.id}
            patientName={a.patientName ?? undefined}
          />
        )}
      />
    </>
  );
}
