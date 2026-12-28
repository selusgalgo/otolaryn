import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { DraftsCard } from "@/components/dashboard/drafts-card";
import { EntriesCard } from "@/components/dashboard/entries-card";
import { FirstStepsCard } from "@/components/dashboard/first-steps-card";
import { FreeSlotsCard } from "@/components/dashboard/free-slots-card";
import { HomeViewSwitch } from "@/components/dashboard/home-view-switch";
import { MyPatients } from "@/components/dashboard/my-patients";
import {
  PatientSearchCard,
  PatientSearchDialog,
} from "@/components/dashboard/patient-search";
import {
  PendingCard,
  type PendingLink,
} from "@/components/dashboard/pending-card";
import { PractitionersTodayCard } from "@/components/dashboard/practitioners-today-card";
import { SetupCard, SetupMiniCard } from "@/components/dashboard/setup-card";
import { WaitingRoom } from "@/components/dashboard/waiting-room";
import { WeekAhead } from "@/components/dashboard/week-ahead";
import { PageHeader } from "@/components/layout/page-header";
import { CreatePatientDialog } from "@/components/patients/create-patient-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { agendaHref, shiftDays } from "@/lib/agenda-period";
import { getActiveAntecedenteTypes } from "@/lib/antecedentes";
import { apiFetch } from "@/lib/api";
import {
  fetchAppointmentDefaults,
  fetchAppointmentTypes,
} from "@/lib/appointment-defaults";
import {
  agendaViewer,
  daySummary,
  daySummaryText,
} from "@/lib/appointment-next-step";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { getCurrentUser } from "@/lib/auth";
import { parseDateKey } from "@/lib/calendar-grid";
import {
  clinicDateInputValue,
  clinicLocalToUtcIso,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import { canWriteDraft, responsibleLabel } from "@/lib/consultation-people";
import { isDoctor, withHonorific } from "@/lib/doctor-name";
import {
  appointmentsOn,
  daysAhead,
  draftsToSign,
  groupDrafts,
  nextFreeSlots,
  practitionersToday,
  unconfirmedNextDay,
  upcomingDays,
} from "@/lib/home-day";
import { homeViews, resolveHomeView, type HomeView } from "@/lib/home-view";
import { getInsuranceOptions } from "@/lib/insurance";
import { decodeJwtClaims } from "@/lib/jwt";
import { getPractitionerOptions } from "@/lib/practitioners";
import { canStartPracticing } from "@/lib/roles";
import { getSessionToken } from "@/lib/session";
import { setupProgress } from "@/lib/setup-status";
import type {
  AppointmentOutsideSchedule,
  Paginated,
  Patient,
  Schedule,
  SetupState,
  TodayDashboard,
  UnclosedAppointments,
} from "@/lib/types";

// Cuántas horas libres se ofrecen; el resto, en la Agenda.
const NEXT_SLOTS = 6;

const longDay = (iso: string) =>
  formatInClinicTimeZone(iso, { day: "numeric", month: "long" });

// Mensajes de WhatsApp sin leer. null: la clínica no lo usa, o no se ha podido
// saber; en la Agenda sigue estando.
async function whatsappUnread(): Promise<number | null> {
  try {
    const { enabled } = await apiFetch<{ enabled: boolean }>(
      "/whatsapp-booking/feature-status",
    );
    if (!enabled) return null;
    const { count } = await apiFetch<{ count: number }>(
      "/whatsapp-booking/activity/unread",
    );
    return count;
  } catch {
    return null;
  }
}

const isPatientless = () =>
  apiFetch<Paginated<Patient>>("/patients?page=1&pageSize=1").then(
    ({ total }) => total === 0,
    () => false,
  );

type Drafts = NonNullable<TodayDashboard["drafts"]>;

function draftLinks(
  view: HomeView,
  drafts: Drafts,
  userId?: string,
): PendingLink[] {
  if (view === "clinic") {
    if (drafts.length === 0) return [];
    return [
      {
        key: "drafts",
        count: drafts.length,
        label:
          drafts.length === 1 ? "borrador sin firmar" : "borradores sin firmar",
        detail: groupDrafts(drafts)
          .map(
            (group) =>
              `${responsibleLabel(group.drafts[0]) ?? "Sin responsable"}: ${group.drafts.length}`,
          )
          .join(" · "),
        href: "#borradores",
        action: "Ver",
      },
    ];
  }
  const mine = draftsToSign(drafts, userId);
  if (mine.length === 0) return [];
  const oldest = mine.reduce((a, b) => (a.visitDate <= b.visitDate ? a : b));
  return [
    {
      key: "drafts",
      count: mine.length,
      label:
        mine.length === 1 ? "borrador por firmar" : "borradores por firmar",
      detail:
        mine.length === 1
          ? `${oldest.patientName ?? "Paciente dado de baja"}, del ${longDay(oldest.visitDate)}`
          : `El más antiguo, del ${longDay(oldest.visitDate)}`,
      ...(mine.length === 1
        ? {
            href: `/patients/${oldest.patientId}/clinical-entries/${oldest.id}`,
            action: "Firmar",
          }
        : { href: "#borradores", action: "Ver" }),
    },
  ];
}

function QuickLinks() {
  const links = [
    ["Apuntar una ausencia", "/settings/schedule#practitioner-schedules"],
    ["Cambiar el horario de la clínica", "/settings/schedule#clinic-hours"],
    ["Ver el cuadrante de profesionales", "/appointments/roster"],
    ["Añadir un usuario", "/users"],
  ];
  return (
    <Card>
      <CardContent>
        <h2 className="mb-1 text-base font-semibold">Accesos rápidos</h2>
        <ul>
          {links.map(([label, href]) => (
            <li key={href}>
              <Link
                href={href}
                className="flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline lg:min-h-9"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

// Lo de hoy a la izquierda; a la derecha (debajo, en el móvil), lo pendiente y
// los próximos días.
function Columns({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="grid gap-4">{main}</div>
      <div className="grid gap-4">{aside}</div>
    </div>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  // The clinic's own calendar day, not the executing process's — this page
  // renders server-side on a server in UTC, where reading the date directly
  // off `new Date()` would show the wrong day right around midnight Madrid
  // time.
  const now = new Date().toISOString();
  const todayKey = clinicDateInputValue(now);
  const days = upcomingDays(todayKey);
  const [me, { view: requestedView }] = await Promise.all([
    getCurrentUser(),
    searchParams,
  ]);
  const userId = decodeJwtClaims(await getSessionToken())?.sub;
  const views = homeViews(me);
  const view = resolveHomeView(views, requestedView);
  const isAdmin = me.role === "admin";
  // Un administrador que pasa consulta ve la agenda de todos: en «Mis
  // pacientes» solo se piden las suyas.
  const onlyMine = view === "doctor" && isAdmin ? userId : undefined;
  // A profesional an admin has turned Agenda access off for loses the whole
  // module — GET /appointments 403s for them now (AgendaAccessGuard), so this
  // skips ever calling it instead of letting Promise.all below reject and
  // take the whole page down with it.
  const canSeeAgenda = me.role !== "profesional" || me.agendaAccess;
  const managesAgenda = me.role !== "profesional";

  const [
    dashboard,
    appointments,
    practitioners,
    schedule,
    unclosed,
    outside,
    unread,
    setup,
    appointmentDefaults,
    appointmentTypes,
    insuranceOptions,
  ] = await Promise.all([
    apiFetch<TodayDashboard>(`/dashboard/today?date=${todayKey}`),
    canSeeAgenda
      ? fetchAllAppointments(
          clinicLocalToUtcIso(todayKey, "00:00"),
          // Hasta justo antes de que empiece el octavo día.
          new Date(
            Date.parse(
              clinicLocalToUtcIso(shiftDays(todayKey, days.length), "00:00"),
            ) - 1,
          ).toISOString(),
          onlyMine,
        )
      : [],
    getPractitionerOptions(),
    // Read-only for every tenant role here too (see SettingsController).
    apiFetch<Schedule>("/settings/schedule"),
    canSeeAgenda
      ? apiFetch<UnclosedAppointments>(
          `/appointments/unclosed${onlyMine ? `?practitionerId=${onlyMine}` : ""}`,
        )
      : { total: 0, data: [] },
    managesAgenda
      ? apiFetch<AppointmentOutsideSchedule[]>("/appointments/outside-schedule")
      : [],
    managesAgenda && view !== "doctor" ? whatsappUnread() : null,
    // La puesta en marcha solo la ve el administrador. Si falla, Inicio
    // sigue sin ella.
    isAdmin
      ? apiFetch<SetupState>("/settings/setup-status").catch(() => null)
      : null,
    fetchAppointmentDefaults(),
    fetchAppointmentTypes(),
    getInsuranceOptions(),
  ]);

  // Una clínica recién creada empieza por el asistente de configuración, hasta
  // que se termina o se deja para más tarde.
  if (setup?.assistant.status === "pending") redirect("/setup");

  const agendaReady =
    !setup ||
    setup.milestones.find((m) => m.key === "agenda")?.status === "done";
  const pendingSetup =
    setup?.showOnDashboard && setupProgress(setup.milestones).next
      ? setup
      : null;
  // Sin ningún paciente no hay nada que enseñar: la configuración y por dónde
  // empezar. Solo se pregunta si tampoco hay citas.
  const starting =
    isAdmin && appointments.length === 0 && (await isPatientless());
  const antecedenteTypes = starting ? await getActiveAntecedenteTypes() : null;

  const today = appointmentsOn(appointments, todayKey);
  const practitionerIds = onlyMine
    ? [onlyMine]
    : practitioners?.map((p) => p.id);
  const tools: AppointmentTools = {
    viewer: agendaViewer(me.role, userId),
    todayKey,
    practitioners,
    durationOptions: appointmentDefaults.durationOptions,
    appointmentTypes,
  };

  // clinicalEntries y drafts son null (no solo vacíos) para recepción. En «Mis
  // pacientes», un administrador ve solo los suyos.
  const ownOnly = <T extends Drafts[number]>(entries: T[] | null): T[] =>
    (entries ?? []).filter(
      (entry) => !onlyMine || canWriteDraft(entry, userId),
    );
  const drafts = view === "desk" ? [] : ownOnly(dashboard.drafts);
  const todayIds = new Set(dashboard.appointments?.map((a) => a.id));
  const otherEntries =
    view === "desk"
      ? []
      : ownOnly(dashboard.clinicalEntries).filter(
          (entry) => !entry.appointmentId || !todayIds.has(entry.appointmentId),
        );

  const unconfirmed =
    view === "desk" ? unconfirmedNextDay(appointments, todayKey) : null;
  const whatsappNeedsAttention =
    view === "clinic" &&
    setup?.milestones.some(
      (m) => m.key === "whatsapp" && m.status === "attention",
    );
  const pendingLinks: PendingLink[] = [
    ...(unconfirmed
      ? [
          {
            key: "unconfirmed",
            count: unconfirmed.count,
            label: `${
              unconfirmed.count === 1 ? "cita" : "citas"
            } sin confirmar ${
              unconfirmed.dateKey === days[1]
                ? "para mañana"
                : `para el ${parseDateKey(
                    unconfirmed.dateKey,
                  ).toLocaleDateString("es-ES", { weekday: "long" })}`
            }`,
            detail: "Llama o escribe a los pacientes",
            href: agendaHref(unconfirmed.dateKey, undefined, "day"),
            action: "Ver",
          },
        ]
      : []),
    ...(unread
      ? [
          {
            key: "whatsapp",
            count: unread,
            label:
              unread === 1
                ? "novedad de WhatsApp sin leer"
                : "novedades de WhatsApp sin leer",
            href: "/appointments/whatsapp",
            action: "Ver",
          },
        ]
      : []),
    ...(whatsappNeedsAttention
      ? [
          {
            key: "whatsapp-connection",
            label: "WhatsApp requiere atención",
            detail: "Las reservas o los recordatorios pueden estar parados",
            href: "/settings/whatsapp-booking",
            action: "Revisar",
          },
        ]
      : []),
    ...draftLinks(view, drafts, userId),
  ];

  const slots =
    view === "desk"
      ? nextFreeSlots(
          days,
          { appointments, schedule, practitioners },
          appointmentDefaults.defaultDurationMinutes,
          NEXT_SLOTS,
        )
      : null;

  const search = { practitioners, insuranceOptions, canBook: canSeeAgenda };
  const { total } = daySummary(today);
  const summary = starting
    ? "Vamos a preparar tu clínica"
    : canSeeAgenda
      ? view === "clinic" && total > 0
        ? `${total === 1 ? "1 cita" : `${total} citas`} en la clínica`
        : daySummaryText(today)
      : null;

  const pendingCard = (
    <PendingCard
      title={
        view === "clinic" ? "Pendiente en la clínica" : "Te queda por hacer"
      }
      links={pendingLinks}
      unclosed={unclosed}
      outside={
        onlyMine
          ? outside.filter((a) => a.practitionerId === onlyMine)
          : outside
      }
    />
  );
  const week = canSeeAgenda && (
    <WeekAhead
      days={daysAhead(days, appointments, schedule, practitionerIds)}
      practitionerId={onlyMine}
    />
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
        description={
          <span className="inline-block first-letter:uppercase">
            {formatInClinicTimeZone(now, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
            {summary && ` · ${summary}`}
          </span>
        }
        actions={
          !starting && (
            <>
              {view === "doctor" ? (
                <PatientSearchDialog {...search} />
              ) : (
                <CreatePatientDialog
                  insuranceOptions={insuranceOptions}
                  triggerVariant="outline"
                />
              )}
              {canSeeAgenda && (
                <NewAppointmentDialog
                  practitioners={practitioners}
                  triggerVariant={view === "doctor" ? "outline" : undefined}
                />
              )}
            </>
          )
        }
      />

      {!starting && <HomeViewSwitch views={views} current={view} />}

      {/* Entera en «Toda la clínica» y siempre que falte algo para dar citas;
          en «Mis pacientes», si no, una línea a un lado. */}
      {pendingSetup && (view === "clinic" || starting || !agendaReady) && (
        <SetupCard
          setup={pendingSetup}
          canStartPracticing={canStartPracticing(me.role, me.staffFunction)}
          defaultOpen={starting || !agendaReady}
        />
      )}

      {isAdmin && (
        <FirstStepsCard
          show={starting}
          agendaReady={agendaReady}
          practitioners={practitioners}
          insuranceOptions={insuranceOptions}
          antecedenteTypes={antecedenteTypes ?? undefined}
        />
      )}

      {!starting && view === "doctor" && (
        <Columns
          main={
            <>
              {canSeeAgenda && (
                <MyPatients
                  appointments={today}
                  lastVisits={dashboard.lastVisits}
                  tools={tools}
                  now={now}
                />
              )}
              {(otherEntries.length > 0 || !canSeeAgenda) && (
                <EntriesCard
                  title={
                    canSeeAgenda ? "Otras consultas de hoy" : "Consultas de hoy"
                  }
                  entries={otherEntries}
                />
              )}
              <DraftsCard groups={groupDrafts(drafts)} currentUserId={userId} />
            </>
          }
          aside={
            <>
              {pendingCard}
              {pendingSetup && agendaReady && (
                <SetupMiniCard setup={pendingSetup} />
              )}
              {week}
            </>
          }
        />
      )}

      {!starting && view === "desk" && (
        <>
          <PatientSearchCard {...search} />
          <Columns
            main={<WaitingRoom appointments={today} tools={tools} />}
            aside={
              <>
                {pendingCard}
                <FreeSlotsCard
                  next={slots}
                  todayKey={todayKey}
                  appointments={
                    slots ? appointmentsOn(appointments, slots.dateKey) : []
                  }
                  schedule={schedule}
                  defaultDurationMinutes={
                    appointmentDefaults.defaultDurationMinutes
                  }
                  durationOptions={appointmentDefaults.durationOptions}
                  appointmentTypes={appointmentTypes}
                />
              </>
            }
          />
        </>
      )}

      {!starting && view === "clinic" && (
        <Columns
          main={
            <>
              <PractitionersTodayCard
                todayKey={todayKey}
                days={practitionersToday(
                  practitioners ?? [],
                  todayKey,
                  today,
                  schedule,
                  appointmentDefaults.defaultDurationMinutes,
                )}
              />
              {pendingCard}
              <WaitingRoom appointments={today} tools={tools} />
              {otherEntries.length > 0 && (
                <EntriesCard
                  title="Otras consultas de hoy"
                  entries={otherEntries}
                />
              )}
              <DraftsCard groups={groupDrafts(drafts)} currentUserId={userId} />
            </>
          }
          aside={
            <>
              {week}
              <QuickLinks />
            </>
          }
        />
      )}
    </div>
  );
}
