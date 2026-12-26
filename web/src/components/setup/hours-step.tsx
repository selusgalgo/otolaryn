"use client";

import { useRouter } from "next/navigation";
import { ScheduleForm } from "@/components/settings/schedule-form";
import { Label } from "@/components/ui/label";
import { saveHoursStepAction } from "@/lib/actions/setup-assistant";
import { stepHref } from "@/lib/setup-assistant";
import type { DaySchedule, HolidaySettings } from "@/lib/types";
import { StepFooter, type StepLinks } from "./step-footer";

export function HoursStep({
  days,
  holidays,
  links,
}: {
  days: DaySchedule[];
  holidays: HolidaySettings;
  links: StepLinks;
}) {
  const router = useRouter();
  return (
    <ScheduleForm
      action={saveHoursStepAction}
      initialDays={days}
      onSuccess={() => router.push(stepHref(links.next))}
      renderFooter={(pending) => (
        <StepFooter previous={links.previous} pending={pending} />
      )}
    >
      <div className="space-y-2 border-b pb-4">
        <Label htmlFor="setup-region">Comunidad autónoma</Label>
        <select
          id="setup-region"
          name="region"
          defaultValue={holidays.region ?? ""}
          aria-describedby="setup-region-hint"
          className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm sm:max-w-xs"
        >
          <option value="">Sin elegir (solo festivos nacionales)</option>
          {holidays.regions.map((region) => (
            <option key={region.code} value={region.code}>
              {region.name}
            </option>
          ))}
        </select>
        <p id="setup-region-hint" className="text-sm text-muted-foreground">
          Para cerrar la agenda en sus festivos. Los de tu municipio se añaden
          después, en Configuración.
        </p>
      </div>
    </ScheduleForm>
  );
}
