"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createSchedulePeriodAction,
  deleteSchedulePeriodAction,
  resetPractitionerScheduleAction,
  updatePractitionerScheduleAction,
  updateSchedulePeriodAction,
} from "@/lib/actions/settings";
import { parseDateKey } from "@/lib/calendar-grid";
import type {
  DaySchedule,
  PractitionerSchedule,
  SchedulePeriodDetail,
} from "@/lib/types";
import { ScheduleForm, WEEKDAY_LABELS } from "./schedule-form";

export interface PractitionerName {
  id: string;
  name: string;
}

const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

function weekdays(days: DaySchedule[]): string {
  return listFormat.format(
    days
      .filter((day) => day.slots.length > 0)
      .map((day) => WEEKDAY_LABELS[day.weekday].toLowerCase()),
  );
}

function summary(days: DaySchedule[] | undefined): string {
  if (!days) return "Sigue el horario de la clínica";
  return `Horario propio: ${weekdays(days)}`;
}

function formatDay(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatPeriodDates({
  startsOn,
  endsOn,
}: Pick<SchedulePeriodDetail, "startsOn" | "endsOn">): string {
  return startsOn === endsOn
    ? formatDay(startsOn)
    : `Del ${formatDay(startsOn)} al ${formatDay(endsOn)}`;
}

// Qué se está editando: el horario de siempre de alguien o un turno por
// fechas suyo (sin `period`, uno nuevo).
type Editing =
  | { kind: "base"; practitionerId: string }
  | {
      kind: "period";
      practitionerId: string;
      period?: SchedulePeriodDetail;
    };

export function PractitionerSchedulesList({
  practitioners,
  schedules,
  periods = [],
  clinicDays,
  todayKey,
}: {
  practitioners: PractitionerName[];
  schedules: PractitionerSchedule[];
  // Los que no han terminado, por orden de fecha.
  periods?: SchedulePeriodDetail[];
  clinicDays: DaySchedule[];
  todayKey?: string;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [resetError, setResetError] = useState<string>();
  const [resetting, startReset] = useTransition();
  const daysOf = (id: string) =>
    schedules.find((s) => s.practitionerId === id)?.days;
  const editingName = practitioners.find(
    (p) => p.id === editing?.practitionerId,
  )?.name;
  const ownDays = editing && daysOf(editing.practitionerId);

  function close(message?: string) {
    setEditing(null);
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

  function removePeriod(id: string) {
    startReset(async () => {
      const result = await deleteSchedulePeriodAction(id);
      if (result.error) setResetError(result.error);
      else close("Turno quitado.");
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
        {practitioners.map((p) => {
          const own = periods.filter(
            (period) => period.practitionerId === p.id,
          );
          return (
            <li key={p.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-4">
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
                  onClick={() =>
                    setEditing({ kind: "base", practitionerId: p.id })
                  }
                >
                  Cambiar
                </Button>
              </div>
              {own.length > 0 && (
                <ul
                  aria-label={`Turnos por fechas de ${p.name}`}
                  className="space-y-1 border-l-2 pl-3"
                >
                  {own.map((period) => (
                    <li
                      key={period.id}
                      className="flex items-center justify-between gap-4"
                    >
                      <p className="min-w-0 text-sm">
                        <span className="font-medium">
                          {formatPeriodDates(period)}
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {weekdays(period.days)}
                        </span>
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Cambiar el turno de ${p.name}: ${formatPeriodDates(period)}`}
                        onClick={() =>
                          setEditing({
                            kind: "period",
                            practitionerId: p.id,
                            period,
                          })
                        }
                      >
                        Cambiar
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className="text-sm text-primary hover:underline"
                aria-label={`Añadir un turno por fechas a ${p.name}`}
                onClick={() =>
                  setEditing({ kind: "period", practitionerId: p.id })
                }
              >
                + Añadir turno por fechas
              </button>
            </li>
          );
        })}
      </ul>

      <Dialog open={!!editing} onOpenChange={(open) => !open && close()}>
        {editing && editingName && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            {editing.kind === "base" ? (
              <>
                <DialogHeader>
                  <DialogTitle>Horario de {editingName}</DialogTitle>
                  <DialogDescription>
                    Marca los días y horas en que pasa consulta, siempre dentro
                    del horario de la clínica. Sus turnos por fechas mandan
                    sobre este horario esos días.
                  </DialogDescription>
                </DialogHeader>
                <ScheduleForm
                  action={updatePractitionerScheduleAction.bind(
                    null,
                    editing.practitionerId,
                  )}
                  initialDays={ownDays ?? clinicDays}
                  clinicDays={clinicDays}
                  onSuccess={() => close("Horario guardado.")}
                />
                {ownDays && (
                  <div className="space-y-2 border-t pt-4">
                    <Button
                      variant="outline"
                      disabled={resetting}
                      onClick={() => reset(editing.practitionerId)}
                    >
                      {resetting
                        ? "Quitando..."
                        : "Volver al horario de la clínica"}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {editing.period ? "Turno" : "Nuevo turno"} de {editingName}
                  </DialogTitle>
                  <DialogDescription>
                    Entre esas fechas pasa consulta con esta semana en vez de su
                    horario de siempre. Las citas que ya estén dadas no se
                    mueven: te avisaremos de cuáles hay que recolocar.
                  </DialogDescription>
                </DialogHeader>
                <ScheduleForm
                  key={editing.period?.id ?? `nuevo-${editing.practitionerId}`}
                  action={
                    editing.period
                      ? updateSchedulePeriodAction.bind(null, editing.period.id)
                      : createSchedulePeriodAction.bind(
                          null,
                          editing.practitionerId,
                        )
                  }
                  initialDays={editing.period?.days ?? ownDays ?? clinicDays}
                  clinicDays={clinicDays}
                  onSuccess={() => close("Turno guardado.")}
                >
                  <PeriodDates period={editing.period} todayKey={todayKey} />
                </ScheduleForm>
                {editing.period && (
                  <div className="space-y-2 border-t pt-4">
                    <Button
                      variant="outline"
                      disabled={resetting}
                      onClick={() =>
                        editing.period && removePeriod(editing.period.id)
                      }
                    >
                      {resetting ? "Quitando..." : "Quitar este turno"}
                    </Button>
                  </div>
                )}
              </>
            )}
            {resetError && (
              <p role="alert" className="text-sm text-destructive">
                {resetError}
              </p>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

function PeriodDates({
  period,
  todayKey,
}: {
  period?: SchedulePeriodDetail;
  todayKey?: string;
}) {
  const id = useId();
  const [startsOn, setStartsOn] = useState(period?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(period?.endsOn ?? "");
  return (
    <div className="grid grid-cols-12 gap-4">
      <div className="col-span-6 space-y-2">
        <Label htmlFor={`${id}-from`} required>
          Primer día
        </Label>
        <Input
          id={`${id}-from`}
          name="startsOn"
          type="date"
          min={period ? undefined : todayKey}
          value={startsOn}
          onChange={(e) => {
            const value = e.target.value;
            setStartsOn(value);
            if (value && endsOn && endsOn < value) setEndsOn(value);
          }}
          required
        />
      </div>
      <div className="col-span-6 space-y-2">
        <Label htmlFor={`${id}-to`} required>
          Último día
        </Label>
        <Input
          id={`${id}-to`}
          name="endsOn"
          type="date"
          min={startsOn || todayKey}
          value={endsOn}
          onChange={(e) => setEndsOn(e.target.value)}
          required
        />
      </div>
    </div>
  );
}
