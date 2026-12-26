import Link from "next/link";
import { CalendarDaysIcon } from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AppointmentStatusBadge } from "@/components/appointments/appointment-status-badge";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import { nextAppointment, splitByOutcome } from "@/lib/patient-appointments";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, Paginated } from "@/lib/types";

// En la zona horaria de la clínica, no en la del servidor que pinta la ficha.
function formatWhen(iso: string): string {
  return formatInClinicTimeZone(iso, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function practitionerLabel(a: Appointment): string | null {
  return a.practitionerName
    ? withHonorific(a.practitionerName, a.practitionerHonorific)
    : null;
}

// Una cita: fecha y hora (abre su detalle), profesional y estado.
function AppointmentRow({ appointment }: { appointment: Appointment }) {
  const practitioner = practitionerLabel(appointment);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
      <div className="min-w-0">
        <Link
          href={`/appointments/${appointment.id}`}
          className="font-medium text-foreground hover:underline"
        >
          {formatWhen(appointment.scheduledAt)}
        </Link>
        <div className="text-xs text-muted-foreground">
          {practitioner ?? "Profesional no indicado"} ·{" "}
          {appointment.durationMinutes} min
        </div>
      </div>
      <AppointmentStatusBadge status={appointment.status} />
    </li>
  );
}

function AppointmentList({
  id,
  title,
  page,
  emptyText,
  moreText,
}: {
  id: string;
  title: string;
  page: Paginated<Appointment>;
  emptyText: string;
  moreText: (shown: number, total: number) => string;
}) {
  const headingId = `citas-${id}`;
  return (
    <section aria-labelledby={headingId} className="space-y-1">
      <h3 id={headingId} className="text-sm font-semibold">
        {title}
      </h3>
      {page.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="divide-y text-sm">
          {page.data.map((a) => (
            <AppointmentRow key={a.id} appointment={a} />
          ))}
        </ul>
      )}
      {page.total > page.data.length && (
        <p className="text-xs text-muted-foreground">
          {moreText(page.data.length, page.total)}
        </p>
      )}
    </section>
  );
}

// Bloque «Citas» de la ficha: las próximas (de la más cercana a la más
// lejana) y las pasadas (de la más reciente a la más antigua), con «Nueva
// cita» para este paciente ya elegido. Un profesional solo ve sus propias
// citas, igual que en la Agenda (la API lo impone), y aquí se le dice.
export function PatientAppointmentsCard({
  patient,
  upcoming,
  past,
  practitioners,
  onlyOwn,
}: {
  patient: { id: string; name: string };
  upcoming: Paginated<Appointment>;
  past: Paginated<Appointment>;
  practitioners?: PractitionerOption[] | null;
  onlyOwn: boolean;
}) {
  const lists = splitByOutcome(upcoming, past);
  return (
    <Card id="citas">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Citas</CardTitle>
        <NewAppointmentDialog patient={patient} practitioners={practitioners} />
      </CardHeader>
      <CardContent className="space-y-4">
        {onlyOwn && (
          <p className="text-xs text-muted-foreground">
            Solo se muestran tus citas con este paciente.
          </p>
        )}
        <AppointmentList
          id="proximas"
          title="Próximas"
          page={lists.upcoming}
          emptyText="Sin citas próximas."
          moreText={(shown, total) =>
            `Se muestran ${shown} de ${total}: las más cercanas.`
          }
        />
        <AppointmentList
          id="pasadas"
          title="Pasadas"
          page={lists.past}
          emptyText="Sin citas anteriores."
          moreText={(shown, total) =>
            `Se muestran ${shown} de ${total}: las más recientes.`
          }
        />
      </CardContent>
    </Card>
  );
}

// Tarjeta de la cabecera: la próxima cita pendiente, o que no hay ninguna.
export function PatientNextAppointmentCard({
  upcoming,
}: {
  upcoming: Paginated<Appointment>;
}) {
  const next = nextAppointment(upcoming.data);
  const practitioner = next ? practitionerLabel(next) : null;
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDaysIcon className="size-5 text-primary" aria-hidden />
          Próxima cita
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-sm">
        {next ? (
          <>
            <Link
              href={`/appointments/${next.id}`}
              className="font-medium text-foreground hover:underline"
            >
              {formatWhen(next.scheduledAt)}
            </Link>
            <div className="text-muted-foreground">
              {practitioner ?? "Profesional no indicado"}
            </div>
            <AppointmentStatusBadge status={next.status} />
          </>
        ) : (
          <p className="text-muted-foreground">Sin citas próximas.</p>
        )}
      </CardContent>
    </Card>
  );
}
