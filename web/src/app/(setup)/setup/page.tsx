import { redirect } from "next/navigation";
import { AppointmentTypesStep } from "@/components/setup/appointment-types-step";
import { ClinicStep } from "@/components/setup/clinic-step";
import { ConsultationStep } from "@/components/setup/consultation-step";
import { HoursStep } from "@/components/setup/hours-step";
import { ProfessionalsStep } from "@/components/setup/professionals-step";
import { SetupProgress } from "@/components/setup/setup-progress";
import { SummaryStep } from "@/components/setup/summary-step";
import { TeamStep, type TeamMember } from "@/components/setup/team-step";
import { Card, CardContent } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { clinicDateInputValue } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import { decodeJwtClaims } from "@/lib/jwt";
import { practicesMedicine, ROLE_LABELS } from "@/lib/roles";
import { weekSummary } from "@/lib/schedule-summary";
import { getSessionToken } from "@/lib/session";
import {
  currentStep,
  missingIn,
  neighbours,
  practitionerHours,
  setupSteps,
  stepHref,
  withoutContact,
  type SetupStepKey,
} from "@/lib/setup-assistant";
import type {
  AntecedenteType,
  AppointmentType,
  AppUser,
  ClinicProfile,
  ConsentTemplate,
  HolidaySettings,
  InsuranceEntity,
  PractitionerSchedules,
  Schedule,
  SetupState,
} from "@/lib/types";

function practices(user: AppUser): boolean {
  return practicesMedicine(user.role, user.staffFunction);
}

function fullName(user: AppUser): string {
  const name = `${user.firstName} ${user.lastName}`;
  return practices(user) ? withHonorific(name, user.honorific) : name;
}

// El asistente de configuración de una clínica nueva. Cada paso guarda con las
// mismas acciones que Configuración, así que se puede salir en cualquiera.
export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const me = await getCurrentUser();
  if (me.role !== "admin") redirect("/dashboard");

  const [{ step: requested }, setup, allUsers, token] = await Promise.all([
    searchParams,
    apiFetch<SetupState>("/settings/setup-status"),
    apiFetch<AppUser[]>("/users"),
    getSessionToken(),
  ]);
  const users = allUsers.filter((user) => user.active);
  const practitioners = users.filter(practices);
  const steps = setupSteps(practitioners.length);
  const confirmed = setup.assistant.confirmedSteps;
  const step = currentStep(steps, confirmed, requested);
  // El paso va siempre en la dirección: «atrás» en el navegador vuelve al que
  // se estaba viendo, no al primero sin revisar.
  if (requested !== step.key) redirect(stepHref(step.key));

  return (
    <div className="space-y-6">
      <SetupProgress
        steps={steps}
        current={step}
        confirmed={confirmed}
        missing={Object.fromEntries(
          steps.map(({ key }) => [
            key,
            missingIn(key, setup).map(
              (item) => item.hint ?? `Falta: ${item.label}.`,
            ),
          ]),
        )}
      />
      <Card className="overflow-visible">
        <CardContent>
          <StepContent
            step={step.key}
            links={neighbours(steps, step.key)}
            setup={setup}
            users={users}
            practitioners={practitioners}
            myId={decodeJwtClaims(token)?.sub}
          />
        </CardContent>
      </Card>
    </div>
  );
}

async function StepContent({
  step,
  links,
  setup,
  users,
  practitioners,
  myId,
}: {
  step: SetupStepKey;
  links: ReturnType<typeof neighbours>;
  setup: SetupState;
  users: AppUser[];
  practitioners: AppUser[];
  myId?: string;
}) {
  const names = practitioners.map((user) => ({
    id: user.id,
    name: fullName(user),
  }));

  switch (step) {
    case "clinic":
      return (
        <ClinicStep
          profile={await apiFetch<ClinicProfile>("/settings/clinic-profile")}
          links={links}
        />
      );
    case "team": {
      const member = (user: AppUser): TeamMember => ({
        id: user.id,
        name: fullName(user),
        detail: `${ROLE_LABELS[user.role]} · ${user.email}`,
      });
      return (
        <TeamStep
          iPractice={practitioners.some((user) => user.id === myId)}
          otherPractitioners={practitioners
            .filter((user) => user.id !== myId)
            .map(member)}
          staff={users
            .filter((user) => user.id !== myId && !practices(user))
            .map(member)}
          links={links}
        />
      );
    }
    case "hours": {
      const [schedule, holidays] = await Promise.all([
        apiFetch<Schedule>("/settings/schedule"),
        apiFetch<HolidaySettings>("/settings/holidays"),
      ]);
      return (
        <HoursStep days={schedule.days} holidays={holidays} links={links} />
      );
    }
    case "professionals": {
      const [schedule, schedules] = await Promise.all([
        apiFetch<Schedule>("/settings/schedule"),
        apiFetch<PractitionerSchedules>("/settings/practitioner-schedules"),
      ]);
      return (
        <ProfessionalsStep
          practitioners={names}
          schedules={schedules}
          clinicDays={schedule.days}
          todayKey={clinicDateInputValue(new Date().toISOString())}
          links={links}
        />
      );
    }
    case "appointment-types":
      return (
        <AppointmentTypesStep
          types={await apiFetch<AppointmentType[]>(
            "/settings/appointment-types",
          )}
          practitioners={names}
          links={links}
        />
      );
    case "consultation": {
      const [antecedentes, insurers, templates] = await Promise.all([
        apiFetch<AntecedenteType[]>("/antecedente-types"),
        apiFetch<InsuranceEntity[]>("/insurance-entities"),
        apiFetch<ConsentTemplate[]>("/consent-templates"),
      ]);
      const items = setup.milestones.flatMap((milestone) => milestone.items);
      const done = (key: string) =>
        items.some((item) => item.key === key && item.done);
      return (
        <ConsultationStep
          antecedentes={antecedentes}
          insurers={insurers}
          templates={templates}
          reviewed={{
            antecedentes: done("antecedentes"),
            insurers: done("insurers"),
          }}
          links={links}
        />
      );
    }
    case "summary": {
      const [profile, schedule, types, schedules] = await Promise.all([
        apiFetch<ClinicProfile>("/settings/clinic-profile"),
        apiFetch<Schedule>("/settings/schedule"),
        apiFetch<AppointmentType[]>("/settings/appointment-types"),
        apiFetch<PractitionerSchedules>("/settings/practitioner-schedules"),
      ]);
      return (
        <SummaryStep
          setup={setup}
          previous={links.previous}
          lines={[
            {
              step: "clinic",
              label: "Tu clínica",
              value: [
                profile.name,
                profile.address,
                profile.phone,
                withoutContact(profile),
              ]
                .filter(Boolean)
                .join(" · "),
            },
            {
              step: "team",
              label: "Quién pasa consulta",
              value: names.map((p) => p.name).join(", ") || "Nadie todavía",
            },
            {
              step: "hours",
              label: "Horario de la clínica",
              value: weekSummary(schedule.days) || "Cerrada toda la semana",
            },
            // Con uno solo no hay paso: el de la clínica es el suyo.
            ...(names.length > 1
              ? [
                  {
                    step: "professionals" as const,
                    label: "Horario de cada profesional",
                    value: practitionerHours(names, schedules),
                  },
                ]
              : []),
            {
              step: "appointment-types",
              label: "Tipos de cita",
              value:
                types
                  .map((type) => `${type.name} (${type.durationMinutes} min)`)
                  .join(", ") || "Ninguno todavía",
            },
          ]}
        />
      );
    }
  }
}
