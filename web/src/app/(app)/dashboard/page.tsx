import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { isDraftExpiringSoon } from "@/lib/draft-expiry";
import { decodeJwtClaims } from "@/lib/jwt";
import { getSessionToken } from "@/lib/session";
import { AgendaCalendar } from "@/components/dashboard/agenda-calendar";
import { getMonthAppointmentsAction } from "@/lib/actions/appointments";
import { apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { isDoctor, withHonorific } from "@/lib/doctor-name";
import {
  clinicDateInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { getPractitionerOptions } from "@/lib/practitioners";
import type { Patient, Schedule, TodayDashboard } from "@/lib/types";
import { stripHtml, truncateText } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";

// Mismo tope que la columna Motivo de la tabla de Consultas — esta tarjeta
// es más estrecha que esa tabla, pero vive al lado del calendario, no sola
// a ancho completo.
const MOTIVO_MAX_CHARS = 50;

// The clinic's own calendar day, not the executing process's — this page
// renders server-side on a server in UTC, where reading the date directly off
// `new Date()` would show the wrong day/month right around midnight Madrid
// time.
function todayIso(): string {
  return clinicDateInputValue(new Date().toISOString());
}

function formatDateTime(iso: string): string {
  return formatInClinicTimeZone(iso, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function DashboardPage() {
  const date = todayIso();
  const [todayYear, todayMonth] = date.split("-").map(Number); // todayMonth is 1-12
  const me = await getCurrentUser();
  // A profesional an admin has turned Agenda access off for loses the
  // whole module — GET /appointments 403s for them now (AgendaAccessGuard),
  // so this skips ever calling it instead of letting Promise.all below
  // reject and take the whole page down with it.
  const canSeeAgenda = me.role !== "profesional" || me.agendaAccess;
  const [dashboard, monthAppointments, practitioners, schedule] =
    await Promise.all([
      apiFetch<TodayDashboard>(`/dashboard/today?date=${date}`),
      // Feeds the calendar's initial month — see AgendaCalendar, which takes
      // over with its own fetches (getMonthAppointmentsAction) on navigation.
      canSeeAgenda
        ? getMonthAppointmentsAction(todayYear, todayMonth - 1)
        : Promise.resolve([]),
      getPractitionerOptions(),
      // Read-only for every tenant role here too (see SettingsController) —
      // needed to color each day by occupancy, same as Agenda's calendar.
      apiFetch<Schedule>("/settings/schedule"),
    ]);

  // clinicalEntries is null (not just empty) for recepcion — that widget
  // doesn't render for that role at all, see below. The API only returns
  // patientId, not a name, so names are resolved here for display.
  const patientIds = Array.from(
    new Set(
      [...(dashboard.clinicalEntries ?? []), ...(dashboard.drafts ?? [])].map(
        (e) => e.patientId,
      ),
    ),
  );
  const patients = await Promise.all(
    patientIds.map((id) =>
      apiFetch<Patient>(`/patients/${id}`).catch(() => null),
    ),
  );
  const patientById = new Map(
    patients.filter((p): p is Patient => p !== null).map((p) => [p.id, p]),
  );

  function patientName(patientId: string): string {
    const patient = patientById.get(patientId);
    return patient ? `${patient.firstName} ${patient.lastName}` : "—";
  }

  const currentUserId = decodeJwtClaims(await getSessionToken())?.sub;
  const urgentOwnDrafts = (dashboard.drafts ?? []).filter(
    (draft) =>
      draft.authorUserId === currentUserId &&
      isDraftExpiringSoon(draft.draftExpiresAt),
  );
  const urgentDraftIds = new Set(urgentOwnDrafts.map((draft) => draft.id));
  const otherDrafts = (dashboard.drafts ?? []).filter(
    (draft) => !urgentDraftIds.has(draft.id),
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={
          <>
            Hola,{" "}
            {isDoctor(me)
              ? withHonorific(me.firstName, me.honorific)
              : me.firstName}
          </>
        }
      />

      {canSeeAgenda && (
        <AgendaCalendar
          initialYear={todayYear}
          initialMonth={todayMonth - 1}
          initialAppointments={monthAppointments}
          practitioners={practitioners}
          schedule={schedule}
        />
      )}

      {dashboard.clinicalEntries !== null && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historia clínica de hoy</CardTitle>
          </CardHeader>
          <CardContent>
            {dashboard.clinicalEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Sin entradas registradas hoy.
              </p>
            ) : (
              <ul className="divide-y">
                {dashboard.clinicalEntries.map((entry) => (
                  <li key={entry.id} className="py-2">
                    <Link
                      href={`/patients/${entry.patientId}/clinical-entries/${entry.id}`}
                      className="flex items-center justify-between gap-4 hover:underline"
                    >
                      <span className="text-sm">
                        <span className="font-bold">
                          {patientName(entry.patientId)}
                        </span>
                        {" · "}
                        {truncateText(
                          stripHtml(entry.chiefComplaint ?? ""),
                          MOTIVO_MAX_CHARS,
                        )}
                      </span>
                      {/* Mismo estilo de "tag" que la fecha en la tabla de
                          Consultas de la ficha del paciente — consistencia
                          entre ambos listados. */}
                      <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-3 py-1 font-button text-button font-medium text-foreground">
                        {formatDateTime(entry.visitDate)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {urgentOwnDrafts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Borradores que caducan pronto
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {urgentOwnDrafts.map((draft) => (
                <li key={draft.id} className="py-2">
                  <Link
                    href={`/patients/${draft.patientId}/clinical-entries/${draft.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 hover:underline"
                  >
                    <span className="text-sm">
                      <span className="font-bold">
                        {patientName(draft.patientId)}
                      </span>
                      {" · "}
                      {draft.chiefComplaint
                        ? truncateText(
                            stripHtml(draft.chiefComplaint),
                            MOTIVO_MAX_CHARS,
                          )
                        : "Sin motivo todavía"}
                    </span>
                    <span className="flex flex-wrap items-center gap-3">
                      <DraftBadge expiresAt={draft.draftExpiresAt} />
                      <span className="text-sm font-medium">
                        Continuar borrador →
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Borradores de consulta pendientes (los propios; todos los de la clínica
          para un administrador): recordatorio para terminarlos antes de que se
          borren solos a los 10 días. Los que están a punto de caducar salen
          primero y en tono de alerta (ver DraftBadge). */}
      {dashboard.drafts !== null && otherDrafts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Borradores pendientes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {otherDrafts.map((draft) => (
                <li key={draft.id} className="py-2">
                  <Link
                    href={`/patients/${draft.patientId}/clinical-entries/${draft.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 hover:underline"
                  >
                    <span className="text-sm">
                      <span className="font-bold">
                        {patientName(draft.patientId)}
                      </span>
                      {" · "}
                      {draft.chiefComplaint ? (
                        truncateText(
                          stripHtml(draft.chiefComplaint),
                          MOTIVO_MAX_CHARS,
                        )
                      ) : (
                        <span className="text-muted-foreground">
                          Sin motivo todavía
                        </span>
                      )}
                    </span>
                    <DraftBadge expiresAt={draft.draftExpiresAt} />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
