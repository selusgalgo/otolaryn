import { ClipboardDocumentListIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PaperClipIcon,
} from "@heroicons/react/24/outline";
import {
  AppointmentStatusBadge,
  UrgentTag,
} from "@/components/appointments/appointment-status-badge";
import { ClinicalEntryRowActions } from "@/components/clinical-entries/clinical-entry-row-actions";
import { OpenConsultaLink } from "@/components/clinical-entries/consulta-panel";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { canWriteDraft, responsibleLabel } from "@/lib/consultation-people";
import { withHonorific } from "@/lib/doctor-name";
import type { PatientHistory } from "@/lib/patient-history";
import type { Appointment, ClinicalEntry, Paginated } from "@/lib/types";
import { stripHtml } from "@/lib/utils";

// En la zona horaria de la clínica, no en la del servidor que pinta la ficha.
const day = (iso: string) =>
  formatInClinicTimeZone(iso, { dateStyle: "medium" });
const hour = (iso: string) =>
  formatInClinicTimeZone(iso, { hour: "2-digit", minute: "2-digit" });

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

// Una línea: cuándo, qué, y a la derecha lo que se puede hacer. El enlace
// principal ocupa la línea entera (after:inset-0): se acierta en cualquier
// punto y el tabulador para una sola vez.
const ROW_LINK = "after:absolute after:inset-0";

function Row({
  date,
  children,
  action,
}: {
  date: ReactNode;
  children: ReactNode;
  action: ReactNode;
}) {
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 px-(--card-spacing) py-3 hover:bg-muted/40 has-[[aria-current=true]]:bg-info-soft sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
      <div className="col-start-1 font-medium whitespace-nowrap tabular-nums">
        {date}
      </div>
      <div className="col-start-1 min-w-0 space-y-1 sm:col-start-2">
        {children}
      </div>
      <div className="col-start-2 row-span-2 row-start-1 flex items-center gap-1 sm:col-start-3 sm:row-span-1">
        {action}
      </div>
    </li>
  );
}

// Debajo de lo principal, en pequeño: quién, su cita y en qué estado está.
function Meta({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {children}
    </div>
  );
}

function AppointmentRow({ appointment }: { appointment: Appointment }) {
  const { id, scheduledAt } = appointment;
  const practitioner = appointment.practitionerName
    ? withHonorific(
        appointment.practitionerName,
        appointment.practitionerHonorific,
      )
    : "Profesional no indicado";
  return (
    <Row
      date={day(scheduledAt)}
      action={
        <Button
          asChild
          size="sm"
          variant="ghost"
          className="-mr-3 text-primary"
        >
          <Link
            href={`/appointments/${id}`}
            className={ROW_LINK}
            aria-label={`Ver la cita del ${day(scheduledAt)} a las ${hour(scheduledAt)}`}
          >
            Ver
          </Link>
        </Button>
      }
    >
      <p className="flex items-center gap-2">
        <CalendarDaysIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0">
          Cita a las {hour(scheduledAt)}
          {appointment.appointmentTypeName &&
            ` · ${appointment.appointmentTypeName}`}
        </span>
      </p>
      <Meta>
        <span>
          {practitioner} · {appointment.durationMinutes} min
        </span>
        <AppointmentStatusBadge status={appointment.status} />
        {appointment.outOfHoursUrgent && <UrgentTag />}
      </Meta>
    </Row>
  );
}

function ConsultaRow({
  patientId,
  entry,
  appointment,
  viewer,
}: {
  patientId: string;
  entry: ClinicalEntry;
  appointment: Appointment | null;
  viewer: HistoryViewer;
}) {
  const isDraft = entry.status === "borrador";
  const isOwnDraft = isDraft && canWriteDraft(entry, viewer.id);
  const reason = stripHtml(entry.chiefComplaint ?? "").trim();
  const files = entry.attachmentCount ?? 0;
  const date = day(entry.visitDate);
  // Recepción ve qué consultas hay (fecha y profesional), no su contenido.
  const title = !viewer.canViewContent
    ? "Consulta"
    : reason || (isDraft ? "Sin motivo todavía" : "Sin motivo escrito");
  return (
    <Row
      date={date}
      action={
        <>
          {/* Cerradas: se abren en el panel. Borradores: en su página, con su
              autoguardado. */}
          {isDraft ? (
            <Button
              asChild
              size="sm"
              variant={isOwnDraft ? "outline" : "ghost"}
              className={isOwnDraft ? undefined : "text-primary"}
            >
              <Link
                href={`/patients/${patientId}/clinical-entries/${entry.id}`}
                className={ROW_LINK}
                aria-label={
                  isOwnDraft
                    ? `Continuar el borrador del ${date}`
                    : `Ver el borrador del ${date}`
                }
              >
                {isOwnDraft ? "Continuar" : "Ver"}
              </Link>
            </Button>
          ) : (
            <Button
              asChild
              size="sm"
              variant="ghost"
              className="-mr-3 text-primary"
            >
              <OpenConsultaLink
                patientId={patientId}
                entryId={entry.id}
                className={ROW_LINK}
                aria-label={`Ver la consulta del ${date}`}
              >
                Ver
              </OpenConsultaLink>
            </Button>
          )}
          {/* Una consulta cerrada no se elimina; un borrador se descarta. */}
          {isDraft && (isOwnDraft || viewer.canDiscardOthersDrafts) && (
            <div className="relative z-10">
              <ClinicalEntryRowActions
                patientId={patientId}
                entryId={entry.id}
                canDiscard
              />
            </div>
          )}
        </>
      }
    >
      <p
        className={
          viewer.canViewContent && !reason
            ? "text-muted-foreground"
            : "line-clamp-2 font-semibold break-words"
        }
      >
        {title}
      </p>
      <Meta>
        <span>
          {responsibleLabel(entry) ?? "Profesional no indicado"}
          {appointment && (
            <>
              {" · "}
              <Link
                href={`/appointments/${appointment.id}`}
                className="relative z-10 underline underline-offset-2 hover:text-foreground"
              >
                Cita a las {hour(appointment.scheduledAt)}
              </Link>
            </>
          )}
        </span>
        {isDraft && <DraftBadge savedAt={entry.draftUpdatedAt} />}
        {entry.status === "firmada" && <Badge tone="success">Firmada</Badge>}
        {files > 0 && (
          <span className="flex items-center gap-1">
            <PaperClipIcon className="size-3.5" aria-hidden />
            {plural(files, "archivo", "archivos")}
          </span>
        )}
      </Meta>
    </Row>
  );
}

export interface HistoryViewer {
  id: string | undefined;
  canViewContent: boolean;
  // Un administrador descarta borradores de otros.
  canDiscardOthersDrafts: boolean;
  // Un profesional solo ve sus propias citas (la API lo impone).
  onlyOwnAppointments: boolean;
}

// «Historia» de la ficha: consultas y citas en una sola lista, con las citas
// por llegar arriba.
export function PatientHistoryCard({
  patientId,
  history,
  entries,
  appointments,
  viewer,
}: {
  patientId: string;
  history: PatientHistory;
  entries: Paginated<ClinicalEntry>;
  appointments: {
    upcoming: Paginated<Appointment>;
    past: Paginated<Appointment>;
  } | null;
  viewer: HistoryViewer;
}) {
  const { upcoming, items } = history;
  const pages = Math.max(1, Math.ceil(entries.total / entries.pageSize));
  const firstPage = entries.page === 1;
  const citas = appointments
    ? appointments.upcoming.total + appointments.past.total
    : null;
  const notes = appointments
    ? [
        viewer.onlyOwnAppointments &&
          "De las citas, solo se muestran las tuyas.",
        appointments.upcoming.total > appointments.upcoming.data.length &&
          `Próximas citas: se muestran las ${appointments.upcoming.data.length} más cercanas de ${appointments.upcoming.total}.`,
        appointments.past.total > appointments.past.data.length &&
          `Citas pasadas: se muestran las ${appointments.past.data.length} más recientes de ${appointments.past.total}.`,
      ].filter(Boolean)
    : [];

  return (
    <Card id="historia" className="scroll-mt-24 gap-0 pb-0">
      <CardHeader className="flex flex-wrap items-baseline justify-between gap-x-4 pb-(--card-spacing)">
        <CardTitle icon={ClipboardDocumentListIcon}>
          <h2 className="text-base">Historia</h2>
        </CardTitle>
        <p className="text-muted-foreground">
          {plural(entries.total, "consulta", "consultas")}
          {citas !== null && ` · ${plural(citas, "cita", "citas")}`}
        </p>
      </CardHeader>
      <CardContent className="px-0">
        {appointments && firstPage && (
          <section aria-labelledby="proximas-citas" className="border-t">
            <h3
              id="proximas-citas"
              className="px-(--card-spacing) pt-3 text-sm font-medium tracking-normal"
            >
              Próximas citas
            </h3>
            {upcoming.length === 0 ? (
              <p className="px-(--card-spacing) pb-3 text-muted-foreground">
                Ninguna.
              </p>
            ) : (
              <ul className="divide-y">
                {upcoming.map((a) => (
                  <AppointmentRow key={a.id} appointment={a} />
                ))}
              </ul>
            )}
          </section>
        )}
        <section aria-label="Consultas y citas anteriores" className="border-t">
          {items.length === 0 ? (
            <EmptyState
              className="p-(--card-spacing)"
              title={
                appointments
                  ? "Sin consultas ni citas anteriores."
                  : "Sin consultas todavía."
              }
            />
          ) : (
            <ul className="divide-y">
              {items.map((item) =>
                item.kind === "consulta" ? (
                  <ConsultaRow
                    key={item.entry.id}
                    patientId={patientId}
                    entry={item.entry}
                    appointment={item.appointment}
                    viewer={viewer}
                  />
                ) : (
                  <AppointmentRow
                    key={item.appointment.id}
                    appointment={item.appointment}
                  />
                ),
              )}
            </ul>
          )}
        </section>
        {notes.length > 0 && (
          <p className="border-t px-(--card-spacing) py-3 text-xs text-muted-foreground">
            {notes.join(" ")}
          </p>
        )}
        {pages > 1 && (
          <nav
            aria-label="Páginas de la historia"
            className="flex flex-wrap items-center justify-between gap-3 border-t px-(--card-spacing) py-3"
          >
            <span className="text-muted-foreground">
              Página {entries.page} de {pages}
            </span>
            <div className="flex gap-2">
              {!firstPage && (
                <Button asChild size="sm" variant="outline">
                  <Link
                    href={`/patients/${patientId}?entriesPage=${entries.page - 1}#historia`}
                  >
                    <ChevronLeftIcon data-icon="inline-start" />
                    Más recientes
                  </Link>
                </Button>
              )}
              {entries.page < pages && (
                <Button asChild size="sm" variant="outline">
                  <Link
                    href={`/patients/${patientId}?entriesPage=${entries.page + 1}#historia`}
                  >
                    Más antiguas
                    <ChevronRightIcon data-icon="inline-end" />
                  </Link>
                </Button>
              )}
            </div>
          </nav>
        )}
      </CardContent>
    </Card>
  );
}
