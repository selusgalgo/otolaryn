import Link from "next/link";
import {
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  ClockIcon,
  ComputerDesktopIcon,
  DocumentTextIcon,
  ShieldCheckIcon,
  SunIcon,
  TagIcon,
  UserGroupIcon,
  UsersIcon,
  DocumentCheckIcon,
} from "@heroicons/react/24/outline";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TwoFactorCard } from "@/components/account/two-factor-card";
import { OutsideScheduleNotice } from "@/components/appointments/outside-schedule-notice";
import { AbsencesList } from "@/components/settings/absences-list";
import { AntecedenteCategoryCard } from "@/components/settings/antecedente-category-card";
import { AntecedenteTypesForm } from "@/components/settings/antecedente-types-form";
import { AppointmentDefaultsForm } from "@/components/settings/appointment-defaults-form";
import { AppointmentTypesList } from "@/components/settings/appointment-types-list";
import { ClinicProfileForm } from "@/components/settings/clinic-profile-form";
import { ConsentTemplatesList } from "@/components/settings/consent-templates-list";
import { DeviceLockForm } from "@/components/settings/device-lock-form";
import { HolidaysList } from "@/components/settings/holidays-list";
import { InsuranceEntitiesForm } from "@/components/settings/insurance-entities-form";
import { OutsideClinicHoursNotice } from "@/components/settings/outside-clinic-hours-notice";
import { PractitionerSchedulesList } from "@/components/settings/practitioner-schedules-list";
import { ScheduleForm } from "@/components/settings/schedule-form";
import { TeamTwoFactor } from "@/components/settings/team-two-factor";
import { WhatsappSetupWizard } from "@/components/settings/whatsapp-setup-wizard";
import { SetupMilestones } from "@/components/settings/setup-milestones";
import { SettingsSection } from "@/components/settings/settings-section";
import {
  updateAppointmentDefaultsAction,
  updateClinicProfileAction,
  updateScheduleAction,
  updateWhatsappBookingAction,
} from "@/lib/actions/settings";
import { apiFetch } from "@/lib/api";
import { decodeJwtClaims } from "@/lib/jwt";
import { getSessionToken } from "@/lib/session";
import { canStartPracticing } from "@/lib/roles";
import { clinicDateInputValue } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type {
  AntecedenteType,
  AppointmentDefaults,
  AppointmentOutsideSchedule,
  AppointmentType,
  ClinicProfile,
  ConsentTemplate,
  DeviceLock,
  HolidaySettings,
  InsuranceEntity,
  Me,
  PractitionerSchedules,
  Schedule,
  TwoFactorStatus,
  AppUser,
  WhatsappBookingSettings,
  WhatsappConnection,
  SetupState,
} from "@/lib/types";

// Cada sección de Configuración pide solo sus datos. Las rutas y el permiso de
// administrador están en page.tsx.

function practitionerNames(practitioners: AppUser[]) {
  return practitioners.map((u) => ({
    id: u.id,
    name: withHonorific(`${u.firstName} ${u.lastName}`, u.honorific),
  }));
}

export async function ClinicProfileSection() {
  const profile = await apiFetch<ClinicProfile>("/settings/clinic-profile");
  return (
    <SettingsSection id="clinic-profile">
      <Card>
        <CardHeader>
          <CardTitle
            icon={DocumentTextIcon}
            accent="lilac"
            className="text-base"
          >
            Identidad en los PDF exportados
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ClinicProfileForm
            action={updateClinicProfileAction}
            initialProfile={profile}
          />
        </CardContent>
      </Card>
    </SettingsSection>
  );
}

export async function ScheduleSection({ me }: { me: Me }) {
  const [schedule, bookable, practitionerSchedules, outsideSchedule, holidays] =
    await Promise.all([
      apiFetch<Schedule>("/settings/schedule"),
      apiFetch<AppUser[]>("/users?bookable=true"),
      apiFetch<PractitionerSchedules>("/settings/practitioner-schedules"),
      apiFetch<AppointmentOutsideSchedule[]>("/appointments/outside-schedule"),
      apiFetch<HolidaySettings>("/settings/holidays"),
    ]);
  const todayKey = clinicDateInputValue(new Date().toISOString());
  const practitioners = practitionerNames(bookable);
  return (
    <SettingsSection id="schedule">
      <OutsideScheduleNotice appointments={outsideSchedule} />
      <Card id="clinic-hours" className="scroll-mt-20 lg:scroll-mt-6">
        <CardHeader>
          <CardTitle icon={ClockIcon} accent="sky" className="text-base">
            Horario de la clínica
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ScheduleForm
            action={updateScheduleAction}
            initialDays={schedule.days}
          />
          <OutsideClinicHoursNotice
            practitioners={practitioners}
            schedules={practitionerSchedules.practitioners}
            periods={practitionerSchedules.periods}
            clinicDays={schedule.days}
          />
        </CardContent>
      </Card>
      <Card id="practitioner-schedules" className="scroll-mt-20 lg:scroll-mt-6">
        <CardHeader>
          <CardTitle icon={UserGroupIcon} accent="sky" className="text-base">
            Horario por profesional
          </CardTitle>
        </CardHeader>
        <CardContent>
          <PractitionerSchedulesList
            practitioners={practitioners}
            schedules={practitionerSchedules.practitioners}
            periods={practitionerSchedules.periods}
            clinicDays={schedule.days}
            todayKey={todayKey}
            canStartPracticing={canStartPracticing(me.role, me.staffFunction)}
          />
        </CardContent>
      </Card>
      <Card id="holidays" className="scroll-mt-20 lg:scroll-mt-6">
        <CardHeader>
          <CardTitle icon={SunIcon} accent="sky" className="text-base">
            Festivos
          </CardTitle>
        </CardHeader>
        <CardContent>
          <HolidaysList settings={holidays} todayKey={todayKey} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle icon={CalendarDaysIcon} accent="sky" className="text-base">
            Vacaciones y ausencias
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AbsencesList
            practitioners={practitioners}
            absences={practitionerSchedules.absences}
            todayKey={todayKey}
          />
        </CardContent>
      </Card>
    </SettingsSection>
  );
}

export async function AppointmentsSection() {
  const [appointmentDefaults, appointmentTypes, bookable] = await Promise.all([
    apiFetch<AppointmentDefaults>("/settings/appointment-defaults"),
    apiFetch<AppointmentType[]>("/settings/appointment-types"),
    apiFetch<AppUser[]>("/users?bookable=true"),
  ]);
  return (
    <SettingsSection id="appointments">
      <Card id="appointment-types" className="scroll-mt-20 lg:scroll-mt-6">
        <CardHeader>
          <CardTitle icon={TagIcon} accent="blue" className="text-base">
            Tipos de cita
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AppointmentTypesList
            types={appointmentTypes}
            practitioners={practitionerNames(bookable)}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle icon={ClockIcon} accent="sky" className="text-base">
            Duración de las citas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AppointmentDefaultsForm
            action={updateAppointmentDefaultsAction}
            initialDefaults={appointmentDefaults}
          />
        </CardContent>
      </Card>
    </SettingsSection>
  );
}

// Solo si la plataforma se lo ha habilitado a la clínica.
export async function WhatsappSection() {
  const whatsapp = await apiFetch<WhatsappBookingSettings>(
    "/settings/whatsapp-booking",
  );
  if (!whatsapp.platformEnabled) redirect("/settings");
  const [practitioners, appointmentTypes, connection] = await Promise.all([
    apiFetch<AppUser[]>("/users?bookable=true"),
    apiFetch<AppointmentType[]>("/settings/appointment-types"),
    // Si la API no deja consultarla (p. ej. un entorno limitado a otra
    // clínica), no se rompe la página: se dice que no está disponible.
    apiFetch<WhatsappConnection>("/settings/whatsapp-connection").catch(() => ({
      status: "unavailable" as const,
    })),
  ]);
  return (
    <SettingsSection id="whatsapp-booking">
      <Card>
        <CardHeader>
          <CardTitle
            icon={ChatBubbleLeftRightIcon}
            accent="sand"
            className="text-base"
          >
            Reservas por WhatsApp
          </CardTitle>
        </CardHeader>
        <CardContent>
          <WhatsappSetupWizard
            action={updateWhatsappBookingAction}
            settings={whatsapp}
            practitioners={practitioners}
            connection={connection}
            appointmentTypes={appointmentTypes}
          />
        </CardContent>
      </Card>
    </SettingsSection>
  );
}

export async function AntecedentesSection() {
  const types = await apiFetch<AntecedenteType[]>("/antecedente-types");
  return (
    <SettingsSection id="antecedentes">
      {/* Una lista debajo de otra hasta pantallas muy anchas: en dos
            columnas los nombres largos se partían a media palabra. */}
      <div className="grid gap-4 2xl:grid-cols-2">
        <AntecedenteCategoryCard title="Antecedentes personales">
          <AntecedenteTypesForm
            category="personal"
            initialTypes={types.filter((t) => t.category === "personal")}
          />
        </AntecedenteCategoryCard>
        <AntecedenteCategoryCard title="Antecedentes familiares">
          <AntecedenteTypesForm
            category="familiar"
            initialTypes={types.filter((t) => t.category === "familiar")}
          />
        </AntecedenteCategoryCard>
      </div>
    </SettingsSection>
  );
}

export async function InsuranceSection() {
  const insuranceEntities = await apiFetch<InsuranceEntity[]>(
    "/insurance-entities",
  );
  return (
    <SettingsSection id="insurance">
      <Card>
        <CardHeader>
          <CardTitle icon={ShieldCheckIcon} accent="blue" className="text-base">
            Aseguradoras
          </CardTitle>
        </CardHeader>
        <CardContent>
          <InsuranceEntitiesForm initialEntities={insuranceEntities} />
        </CardContent>
      </Card>
    </SettingsSection>
  );
}

export async function ConsentsSection() {
  const consentTemplates =
    await apiFetch<ConsentTemplate[]>("/consent-templates");
  return (
    <SettingsSection id="consents">
      <Card>
        <CardHeader>
          <CardTitle
            icon={DocumentCheckIcon}
            accent="lilac"
            className="text-base"
          >
            Textos para firmar
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ConsentTemplatesList templates={consentTemplates} />
        </CardContent>
      </Card>
    </SettingsSection>
  );
}

export async function SecuritySection() {
  const [twoFactor, users, deviceLock, token] = await Promise.all([
    apiFetch<TwoFactorStatus>("/account/two-factor"),
    apiFetch<AppUser[]>("/users"),
    apiFetch<DeviceLock>("/settings/device-lock"),
    getSessionToken(),
  ]);
  return (
    <SettingsSection id="security">
      <TwoFactorCard status={twoFactor} title="Tu verificación en dos pasos" />
      {/* Con una sola persona, su tarjeta ya lo dice todo. */}
      {users.filter((user) => user.active).length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle icon={UsersIcon} accent="sand" className="text-base">
              Verificación del equipo
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TeamTwoFactor users={users} meId={decodeJwtClaims(token)?.sub} />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle
            icon={ComputerDesktopIcon}
            accent="blue"
            className="text-base"
          >
            Dispositivos autorizados
          </CardTitle>
        </CardHeader>
        <CardContent>
          <DeviceLockForm initialDeviceLock={deviceLock} />
        </CardContent>
      </Card>
    </SettingsSection>
  );
}

// Qué falta por configurar. Es la portada en el ordenador (/settings) y una
// sección más en el móvil (/settings/setup).
export async function SetupSection({ me }: { me: Me }) {
  const setup = await apiFetch<SetupState>("/settings/setup-status");
  return (
    <SettingsSection id="setup">
      <Button asChild variant="outline">
        <Link href="/setup">Abrir la configuración guiada</Link>
      </Button>
      <SetupMilestones
        state={setup}
        canStartPracticing={canStartPracticing(me.role, me.staffFunction)}
      />
    </SettingsSection>
  );
}
