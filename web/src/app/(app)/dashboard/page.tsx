import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { decodeJwtClaims } from "@/lib/jwt";
import { getSessionToken } from "@/lib/session";
import { AttentionTiles } from "@/components/dashboard/attention-tiles";
import { HomeAgenda } from "@/components/dashboard/home-agenda";
import { getMonthAppointmentsAction } from "@/lib/actions/appointments";
import { apiFetch } from "@/lib/api";
import {
  fetchAppointmentDefaults,
  fetchAppointmentTypes,
} from "@/lib/appointment-defaults";
import { agendaViewer, daySummaryText } from "@/lib/appointment-next-step";
import { getCurrentUser } from "@/lib/auth";
import { canStartPracticing } from "@/lib/roles";
import { canResumeAssistant } from "@/lib/setup-assistant";
import { pendingSetupSteps } from "@/lib/setup-status";
import { Button } from "@/components/ui/button";
import { isDoctor, withHonorific } from "@/lib/doctor-name";
import {
  clinicDateInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { getPractitionerOptions } from "@/lib/practitioners";
import {
  canWriteDraft,
  responsibleLabel,
  writtenByLabel,
} from "@/lib/consultation-people";
import type {
  ClinicalEntry,
  Schedule,
  SetupState,
  TodayDashboard,
  UnclosedAppointments,
} from "@/lib/types";
import { stripHtml, truncateText } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { SetupMilestones } from "@/components/settings/setup-milestones";
import { Badge } from "@/components/ui/badge";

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
  const [
    dashboard,
    monthAppointments,
    practitioners,
    schedule,
    unclosed,
    setup,
    appointmentDefaults,
    appointmentTypes,
  ] = await Promise.all([
    apiFetch<TodayDashboard>(`/dashboard/today?date=${date}`),
    // Feeds the calendar's initial month — see HomeAgenda, which takes
    // over with its own fetches (getMonthAppointmentsAction) on navigation.
    canSeeAgenda
      ? getMonthAppointmentsAction(todayYear, todayMonth - 1)
      : Promise.resolve([]),
    getPractitionerOptions(),
    // Read-only for every tenant role here too (see SettingsController) —
    // needed to color each day by occupancy, same as Agenda's calendar.
    apiFetch<Schedule>("/settings/schedule"),
    canSeeAgenda
      ? apiFetch<UnclosedAppointments>("/appointments/unclosed")
      : Promise.resolve({ total: 0, data: [] }),
    // La puesta en marcha solo la ve el administrador. Si falla, Inicio
    // sigue sin ella.
    me.role === "admin"
      ? apiFetch<SetupState>("/settings/setup-status").catch(() => null)
      : Promise.resolve(null),
    fetchAppointmentDefaults(),
    fetchAppointmentTypes(),
  ]);

  // Una clínica recién creada empieza por el asistente de configuración, hasta
  // que se termina o se deja para más tarde.
  if (setup?.assistant.status === "pending") redirect("/setup");

  // clinicalEntries is null (not just empty) for recepcion — that widget
  // doesn't render for that role at all, see below. La API ya trae el nombre
  // del paciente: pedir aquí la ficha de cada uno quedaría en el registro de
  // accesos como si se hubiera abierto.
  function patientName(entry: { patientName?: string | null }): string {
    return entry.patientName ?? "—";
  }

  const currentUserId = decodeJwtClaims(await getSessionToken())?.sub;
  // La API los manda ordenados por profesional responsable (los que aún no
  // tienen, al final): se agrupan sin reordenar.
  const draftGroups: {
    key: string;
    drafts: NonNullable<TodayDashboard["drafts"]>;
  }[] = [];
  for (const draft of dashboard.drafts ?? []) {
    const key = draft.practitionerUserId ?? "sin-responsable";
    const last = draftGroups.at(-1);
    if (last && last.key === key) {
      last.drafts.push(draft);
    } else {
      draftGroups.push({ key, drafts: [draft] });
    }
  }
  function groupLabel(draft: ClinicalEntry): string {
    if (!draft.practitionerUserId) return "Sin profesional responsable";
    if (draft.practitionerUserId === currentUserId) return "Tus borradores";
    return responsibleLabel(draft) ?? "Profesional sin nombre";
  }
  const draftCount = dashboard.drafts?.length ?? 0;

  const todayAppointments = monthAppointments.filter(
    (a) => clinicDateInputValue(a.scheduledAt) === date,
  );
  // Las consultas de una cita de hoy ya están en su cita («Ver consulta»):
  // aquí solo quedan las demás, por ejemplo la de alguien que vino sin cita.
  const todayIds = new Set(todayAppointments.map((a) => a.id));
  const otherEntries = (dashboard.clinicalEntries ?? []).filter(
    (entry) => !entry.appointmentId || !todayIds.has(entry.appointmentId),
  );
  // Con la agenda ya lista, lo que falta de la puesta en marcha es un número;
  // hasta entonces es lo primero que hay que hacer y sale entero.
  const agendaReady =
    setup?.milestones.find((m) => m.key === "agenda")?.status === "done";
  const setupSteps =
    setup?.showOnDashboard && agendaReady
      ? pendingSetupSteps(setup.milestones)
      : 0;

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
        description={
          <span className="inline-block first-letter:uppercase">
            {formatInClinicTimeZone(new Date().toISOString(), {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
            {canSeeAgenda && ` · ${daySummaryText(todayAppointments)}`}
          </span>
        }
      />

      <AttentionTiles
        unclosed={unclosed}
        drafts={draftCount}
        setupSteps={setupSteps}
      />

      {setup?.showOnDashboard && !agendaReady && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Puesta en marcha de la clínica
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Lo que falta para dar citas y pasar consulta. Puedes hacerlo en
              cualquier orden y dejarlo a medias; también está en{" "}
              <Link href="/settings#setup" className="text-primary underline">
                Configuración
              </Link>
              .
            </p>
            {canResumeAssistant(setup) && (
              <Button asChild>
                <Link href="/setup">Continuar la configuración guiada</Link>
              </Button>
            )}
            <SetupMilestones
              state={setup}
              compact
              canStartPracticing={canStartPracticing(me.role, me.staffFunction)}
            />
          </CardContent>
        </Card>
      )}

      {canSeeAgenda && (
        <HomeAgenda
          initialYear={todayYear}
          initialMonth={todayMonth - 1}
          initialAppointments={monthAppointments}
          practitioners={practitioners}
          schedule={schedule}
          viewer={agendaViewer(me.role, currentUserId)}
          defaultDurationMinutes={appointmentDefaults.defaultDurationMinutes}
          durationOptions={appointmentDefaults.durationOptions}
          appointmentTypes={appointmentTypes}
        />
      )}

      {dashboard.clinicalEntries !== null &&
        (otherEntries.length > 0 || !canSeeAgenda) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {canSeeAgenda ? "Otras consultas de hoy" : "Consultas de hoy"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {otherEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sin consultas registradas hoy.
                </p>
              ) : (
                <ul className="divide-y">
                  {otherEntries.map((entry) => (
                    <li key={entry.id} className="py-2">
                      <Link
                        href={`/patients/${entry.patientId}/clinical-entries/${entry.id}`}
                        className="flex items-center justify-between gap-4 hover:underline"
                      >
                        <span className="text-sm">
                          <span className="font-bold">
                            {patientName(entry)}
                          </span>
                          {" · "}
                          {truncateText(
                            stripHtml(entry.chiefComplaint ?? ""),
                            MOTIVO_MAX_CHARS,
                          )}
                        </span>
                        <Badge>{formatDateTime(entry.visitDate)}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

      {/* Borradores de consulta pendientes: con contenido no caducan nunca, así
          que siguen aquí hasta que se firman o se descartan. El profesional ve
          los que escribe o de los que es responsable; el administrador, los de
          cada profesional de la clínica, agrupados por responsable. */}
      {dashboard.drafts !== null && draftCount > 0 && (
        <Card id="borradores" className="scroll-mt-4">
          <CardHeader>
            <CardTitle className="text-base">
              Borradores pendientes ({draftCount})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {draftGroups.map((group) => (
              <section key={group.key} aria-labelledby={`drafts-${group.key}`}>
                <h3
                  id={`drafts-${group.key}`}
                  className="text-sm font-semibold"
                >
                  {groupLabel(group.drafts[0])}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({group.drafts.length})
                  </span>
                </h3>
                <ul className="divide-y">
                  {group.drafts.map((draft) => (
                    <li key={draft.id} className="py-2">
                      <Link
                        href={`/patients/${draft.patientId}/clinical-entries/${draft.id}`}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 hover:underline"
                      >
                        <span className="text-sm">
                          <span className="font-bold">
                            {patientName(draft)}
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
                          {writtenByLabel(draft) && (
                            <span className="block text-xs text-muted-foreground">
                              {writtenByLabel(draft)}
                            </span>
                          )}
                        </span>
                        <span className="flex flex-wrap items-center gap-3">
                          <DraftBadge savedAt={draft.draftUpdatedAt} />
                          <span className="text-sm font-medium">
                            {canWriteDraft(draft, currentUserId)
                              ? "Continuar borrador →"
                              : "Ver borrador →"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
