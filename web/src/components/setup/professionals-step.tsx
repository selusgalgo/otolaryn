"use client";

import {
  PractitionerSchedulesList,
  type PractitionerName,
} from "@/components/settings/practitioner-schedules-list";
import { confirmSetupStepAction } from "@/lib/actions/setup-assistant";
import type { DaySchedule, PractitionerSchedules } from "@/lib/types";
import { StepFooter, useStepSave, type StepLinks } from "./step-footer";

export function ProfessionalsStep({
  practitioners,
  schedules,
  clinicDays,
  todayKey,
  links,
}: {
  practitioners: PractitionerName[];
  schedules: PractitionerSchedules;
  clinicDays: DaySchedule[];
  todayKey: string;
  links: StepLinks;
}) {
  const { error, pending, save } = useStepSave(links.next);
  return (
    <div className="space-y-6">
      <PractitionerSchedulesList
        practitioners={practitioners}
        schedules={schedules.practitioners}
        periods={schedules.periods}
        clinicDays={clinicDays}
        todayKey={todayKey}
      />
      <StepFooter
        previous={links.previous}
        pending={pending}
        error={error}
        label="Continuar"
        onContinue={() => save(() => confirmSetupStepAction("professionals"))}
      />
    </div>
  );
}
