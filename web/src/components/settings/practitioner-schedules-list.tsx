"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  resetPractitionerScheduleAction,
  updatePractitionerScheduleAction,
} from "@/lib/actions/settings";
import type { DaySchedule, PractitionerSchedule } from "@/lib/types";
import { ScheduleForm, WEEKDAY_LABELS } from "./schedule-form";

export interface PractitionerName {
  id: string;
  name: string;
}

const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

function summary(days: DaySchedule[] | undefined): string {
  if (!days) return "Sigue el horario de la clínica";
  const names = days
    .filter((day) => day.slots.length > 0)
    .map((day) => WEEKDAY_LABELS[day.weekday].toLowerCase());
  return `Horario propio: ${listFormat.format(names)}`;
}

export function PractitionerSchedulesList({
  practitioners,
  schedules,
  clinicDays,
}: {
  practitioners: PractitionerName[];
  schedules: PractitionerSchedule[];
  clinicDays: DaySchedule[];
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string>();
  const [resetting, startReset] = useTransition();
  const daysOf = (id: string) =>
    schedules.find((s) => s.practitionerId === id)?.days;
  const editing = practitioners.find((p) => p.id === editingId);
  const ownDays = editing && daysOf(editing.id);

  function close(message?: string) {
    setEditingId(null);
    setResetError(undefined);
    if (message) toast.success(message);
  }

  function reset(id: string) {
    startReset(async () => {
      const result = await resetPractitionerScheduleAction(id);
      if (result.error) setResetError(result.error);
      else close("Vuelve a seguir el horario de la clínica.");
    });
  }

  if (practitioners.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Todavía no hay profesionales que pasen consulta.
      </p>
    );
  }

  return (
    <>
      <ul className="max-w-2xl divide-y">
        {practitioners.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium">{p.name}</p>
              <p className="text-sm text-muted-foreground">
                {summary(daysOf(p.id))}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Cambiar el horario de ${p.name}`}
              onClick={() => setEditingId(p.id)}
            >
              Cambiar
            </Button>
          </li>
        ))}
      </ul>

      <Dialog open={!!editing} onOpenChange={(open) => !open && close()}>
        {editing && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Horario de {editing.name}</DialogTitle>
              <DialogDescription>
                Marca los días y horas en que pasa consulta, siempre dentro del
                horario de la clínica.
              </DialogDescription>
            </DialogHeader>
            <ScheduleForm
              action={updatePractitionerScheduleAction.bind(null, editing.id)}
              initialDays={ownDays ?? clinicDays}
              clinicDays={clinicDays}
              onSuccess={() => close("Horario guardado.")}
            />
            {ownDays && (
              <div className="space-y-2 border-t pt-4">
                <Button
                  variant="outline"
                  disabled={resetting}
                  onClick={() => reset(editing.id)}
                >
                  {resetting
                    ? "Quitando..."
                    : "Volver al horario de la clínica"}
                </Button>
                {resetError && (
                  <p role="alert" className="text-sm text-destructive">
                    {resetError}
                  </p>
                )}
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
