import { ClockIcon } from "@heroicons/react/24/outline";
import { AppointmentStatusActions } from "@/components/appointments/appointment-status-actions";
import { AttentionTable } from "@/components/appointments/attention-table";
import type { UnclosedAppointments } from "@/lib/types";
import { NoticeDetails } from "@/components/ui/notice";

// Citas que ya pasaron y nadie cerró: siguen «Programada», «Confirmada», «Ha
// llegado» o «En consulta». Cada una se cierra aquí mismo con un clic.
export function UnclosedAppointmentsNotice({
  unclosed,
}: {
  unclosed: UnclosedAppointments;
}) {
  const { total } = unclosed;
  if (total === 0) return null;
  return (
    <NoticeDetails
      icon={ClockIcon}
      title={
        total === 1 ? "Hay 1 cita sin cerrar" : `Hay ${total} citas sin cerrar`
      }
    >
      <UnclosedAppointmentsList
        unclosed={unclosed}
        listClassName="max-h-96 overflow-y-auto"
      />
    </NoticeDetails>
  );
}

// La misma lista, también en lo pendiente de Inicio.
export function UnclosedAppointmentsList({
  unclosed: { total, data },
  listClassName,
}: {
  unclosed: UnclosedAppointments;
  listClassName?: string;
}) {
  return (
    <>
      <p>
        Pasaron en los últimos 30 días y no se marcaron como completadas ni como
        no presentadas.
        {total > data.length &&
          ` Se muestran las ${data.length} más recientes.`}
      </p>
      <AttentionTable
        label="Citas sin cerrar"
        appointments={data}
        className={listClassName}
        actions={(a) => (
          <AppointmentStatusActions
            appointmentId={a.id}
            status={a.status}
            patientName={a.patientName ?? undefined}
            // Ya pasó: solo queda decir si se atendió o no vino.
            only={["completed", "no_show"]}
            labelClassName="@2xl:sr-only"
          />
        )}
      />
    </>
  );
}
