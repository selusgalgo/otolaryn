import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { getCurrentUser } from "@/lib/auth";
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
  PractitionerSchedules,
  Schedule,
  AppUser,
  WhatsappBookingSettings,
  SetupState,
  WhatsappConnection,
} from "@/lib/types";

// Every Configuración block on one scrolling page (the side menu in
// layout.tsx jumps between them). Each block keeps its own form and its
// own save — nothing waits for a single "Guardar" at the bottom.
export default async function SettingsPage() {
  // Checked here too, not only in layout.tsx: layout and page render in
  // parallel, so the page must not start fetching for a non-admin.
  const me = await getCurrentUser();
  if (me.role !== "admin") {
    redirect("/dashboard");
  }

  const [
    profile,
    schedule,
    appointmentDefaults,
    antecedenteTypes,
    insuranceEntities,
    deviceLock,
    whatsapp,
    practitioners,
    practitionerSchedules,
    outsideSchedule,
    holidays,
    appointmentTypes,
    setup,
    consentTemplates,
  ] = await Promise.all([
    apiFetch<ClinicProfile>("/settings/clinic-profile"),
    apiFetch<Schedule>("/settings/schedule"),
    apiFetch<AppointmentDefaults>("/settings/appointment-defaults"),
    apiFetch<AntecedenteType[]>("/antecedente-types"),
    apiFetch<InsuranceEntity[]>("/insurance-entities"),
    apiFetch<DeviceLock>("/settings/device-lock"),
    apiFetch<WhatsappBookingSettings>("/settings/whatsapp-booking"),
    apiFetch<AppUser[]>("/users?bookable=true"),
    apiFetch<PractitionerSchedules>("/settings/practitioner-schedules"),
    apiFetch<AppointmentOutsideSchedule[]>("/appointments/outside-schedule"),
    apiFetch<HolidaySettings>("/settings/holidays"),
    apiFetch<AppointmentType[]>("/settings/appointment-types"),
    apiFetch<SetupState>("/settings/setup-status"),
    apiFetch<ConsentTemplate[]>("/consent-templates"),
  ]);
  // Solo si la plataforma le ha habilitado WhatsApp. Si la API no deja
  // consultarla (p. ej. un entorno limitado a otra clínica), no se rompe la
  // página: se dice que no está disponible.
  const whatsappConnection: WhatsappConnection = whatsapp.platformEnabled
    ? await apiFetch<WhatsappConnection>("/settings/whatsapp-connection").catch(
        () => ({ status: "unavailable" as const }),
      )
    : { status: "not_connected" };
  const todayKey = clinicDateInputValue(new Date().toISOString());
  const practitionerNames = practitioners.map((u) => ({
    id: u.id,
    name: withHonorific(`${u.firstName} ${u.lastName}`, u.honorific),
  }));
  const personalTypes = antecedenteTypes.filter(
    (t) => t.category === "personal",
  );
  const familiarTypes = antecedenteTypes.filter(
    (t) => t.category === "familiar",
  );

  return (
    <div className="space-y-12">
      <SettingsSection id="setup">
        <Button asChild variant="outline">
          <Link href="/setup">Abrir la configuración guiada</Link>
        </Button>
        <SetupMilestones
          state={setup}
          canStartPracticing={canStartPracticing(me.role, me.staffFunction)}
        />
      </SettingsSection>

      <SettingsSection id="clinic-profile">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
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

      <SettingsSection id="schedule">
        <OutsideScheduleNotice appointments={outsideSchedule} />
        <Card id="clinic-hours" className="scroll-mt-20 lg:scroll-mt-6">
          <CardHeader>
            <CardTitle className="text-base">Horario de la clínica</CardTitle>
          </CardHeader>
          <CardContent>
            <ScheduleForm
              action={updateScheduleAction}
              initialDays={schedule.days}
            />
            <OutsideClinicHoursNotice
              practitioners={practitionerNames}
              schedules={practitionerSchedules.practitioners}
              periods={practitionerSchedules.periods}
              clinicDays={schedule.days}
            />
          </CardContent>
        </Card>
        <Card
          id="practitioner-schedules"
          className="scroll-mt-20 lg:scroll-mt-6"
        >
          <CardHeader>
            <CardTitle className="text-base">Horario por profesional</CardTitle>
          </CardHeader>
          <CardContent>
            <PractitionerSchedulesList
              practitioners={practitionerNames}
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
            <CardTitle className="text-base">Festivos</CardTitle>
          </CardHeader>
          <CardContent>
            <HolidaysList settings={holidays} todayKey={todayKey} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vacaciones y ausencias</CardTitle>
          </CardHeader>
          <CardContent>
            <AbsencesList
              practitioners={practitionerNames}
              absences={practitionerSchedules.absences}
              todayKey={todayKey}
            />
          </CardContent>
        </Card>
      </SettingsSection>

      <SettingsSection id="appointments">
        <Card id="appointment-types" className="scroll-mt-20 lg:scroll-mt-6">
          <CardHeader>
            <CardTitle className="text-base">Tipos de cita</CardTitle>
          </CardHeader>
          <CardContent>
            <AppointmentTypesList
              types={appointmentTypes}
              practitioners={practitionerNames}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Duración de las citas</CardTitle>
          </CardHeader>
          <CardContent>
            <AppointmentDefaultsForm
              action={updateAppointmentDefaultsAction}
              initialDefaults={appointmentDefaults}
            />
          </CardContent>
        </Card>
      </SettingsSection>

      {whatsapp.platformEnabled && (
        <SettingsSection id="whatsapp-booking">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Reservas por WhatsApp</CardTitle>
            </CardHeader>
            <CardContent>
              <WhatsappSetupWizard
                action={updateWhatsappBookingAction}
                settings={whatsapp}
                practitioners={practitioners}
                connection={whatsappConnection}
                appointmentTypes={appointmentTypes}
              />
            </CardContent>
          </Card>
        </SettingsSection>
      )}

      <SettingsSection id="antecedentes">
        {/* Una lista debajo de otra hasta pantallas muy anchas: en dos
            columnas los nombres largos se partían a media palabra. */}
        <div className="grid gap-4 2xl:grid-cols-2">
          <AntecedenteCategoryCard title="Antecedentes personales">
            <AntecedenteTypesForm
              category="personal"
              initialTypes={personalTypes}
            />
          </AntecedenteCategoryCard>
          <AntecedenteCategoryCard title="Antecedentes familiares">
            <AntecedenteTypesForm
              category="familiar"
              initialTypes={familiarTypes}
            />
          </AntecedenteCategoryCard>
        </div>
      </SettingsSection>

      <SettingsSection id="insurance">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Aseguradoras</CardTitle>
          </CardHeader>
          <CardContent>
            <InsuranceEntitiesForm initialEntities={insuranceEntities} />
          </CardContent>
        </Card>
      </SettingsSection>

      <SettingsSection id="consents">
        <Card>
          <CardContent>
            <ConsentTemplatesList templates={consentTemplates} />
          </CardContent>
        </Card>
      </SettingsSection>

      <SettingsSection id="security">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Dispositivos autorizados
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DeviceLockForm initialDeviceLock={deviceLock} />
          </CardContent>
        </Card>
      </SettingsSection>
    </div>
  );
}
