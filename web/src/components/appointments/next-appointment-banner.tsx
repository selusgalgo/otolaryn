import Link from "next/link";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment } from "@/lib/types";

// Tras firmar: se ofrece dar la próxima cita y, en cuanto el paciente la
// tiene, se dice cuál es en vez de seguir preguntando (se daba dos veces).
export function NextAppointmentBanner({
  patient,
  next,
  practitioners,
  signedBy,
}: {
  patient: { id: string; name: string };
  next: Appointment | null;
  practitioners: PractitionerOption[] | null;
  // Quien firma: se propone una revisión de las que atiende.
  signedBy: string | null;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm"
    >
      {next ? (
        <span>
          Consulta firmada. Próxima cita:{" "}
          <span className="font-medium">
            {formatInClinicTimeZone(next.scheduledAt, {
              weekday: "long",
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          {next.appointmentTypeName && ` · ${next.appointmentTypeName}`}
        </span>
      ) : (
        <span>Consulta firmada. ¿Le damos ya la próxima cita?</span>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {next && (
          <Link
            href={`/appointments/${next.id}`}
            className="font-medium underline underline-offset-2"
          >
            Ver o cambiar la cita
          </Link>
        )}
        {/* El mismo diálogo antes y después: si se quitara al llegar la cita
            nueva, desaparecería antes de avisar de que se ha creado. */}
        <NewAppointmentDialog
          patient={patient}
          practitioners={practitioners}
          triggerLabel={next ? "Dar otra cita" : "Dar la próxima cita"}
          triggerVariant={next ? "outline" : "default"}
          suggestReviewWith={signedBy}
        />
      </div>
    </div>
  );
}
