"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { PencilIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { StartPracticingButton } from "@/components/users/start-practicing-button";
import { AddButton } from "@/components/ui/add-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RowActions } from "@/components/ui/row-actions";
import {
  createSchedulePeriodAction,
  deleteSchedulePeriodAction,
  resetPractitionerScheduleAction,
  updatePractitionerScheduleAction,
  updateSchedulePeriodAction,
  type ScheduleFormState,
} from "@/lib/actions/settings";
import { parseDateKey } from "@/lib/calendar-grid";
import { scheduleFromFormData } from "@/lib/schedule";
import {
  hoursOutsideClinic,
  sameWeek,
  weekSummary,
} from "@/lib/schedule-summary";
import type {
  DaySchedule,
  PractitionerSchedule,
  SchedulePeriodDetail,
} from "@/lib/types";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";
import { ConfirmActionButton } from "./confirm-action-button";
import { ScheduleForm } from "./schedule-form";
import { SettingsList, SettingsListRow } from "./settings-list";

export interface PractitionerName {
  id: string;
  name: string;
}

function summary(days: DaySchedule[] | undefined): string {
  if (!days) return "Sigue el horario de la clínica";
  return `Horario propio: ${weekSummary(days)}`;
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
  canStartPracticing = false,
}: {
  practitioners: PractitionerName[];
  schedules: PractitionerSchedule[];
  // Los que no han terminado, por orden de fecha.
  periods?: SchedulePeriodDetail[];
  clinicDays: DaySchedule[];
  todayKey?: string;
  // Quien lo mira es administrador y aún no pasa consulta.
  canStartPracticing?: boolean;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  // Si el formulario del diálogo tiene cambios sin guardar (para preguntar
  // antes de cerrarlo con Escape, la X o un clic fuera).
  const dirtyRef = useRef(false);
  const setDirty = (dirty: boolean) => {
    dirtyRef.current = dirty;
  };
  const daysOf = (id: string) =>
    schedules.find((s) => s.practitionerId === id)?.days;
  const editingName = practitioners.find(
    (p) => p.id === editing?.practitionerId,
  )?.name;
  const ownDays = editing && daysOf(editing.practitionerId);

  function close(message?: string) {
    dirtyRef.current = false;
    setEditing(null);
    if (message) toast.success(message);
  }

  // Quien sigue el horario de la clínica y se guarda tal cual lo sigue
  // siguiendo. Guardarlo le dejaría una copia fija, y ya no ganaría las horas
  // que la clínica añadiera después.
  const unchangedRef = useRef(false);
  async function saveOwnDays(
    id: string,
    prevState: ScheduleFormState,
    formData: FormData,
  ): Promise<ScheduleFormState> {
    unchangedRef.current =
      !daysOf(id) && sameWeek(scheduleFromFormData(formData), clinicDays);
    return unchangedRef.current
      ? { success: true }
      : updatePractitionerScheduleAction(id, prevState, formData);
  }

  // Tras confirmarlo (ConfirmActionButton, que avisa de que se hizo).
  async function reset(id: string): Promise<{ error?: string }> {
    const result = await resetPractitionerScheduleAction(id);
    if (!result.error) close();
    return result;
  }

  async function removePeriod(id: string): Promise<{ error?: string }> {
    const result = await deleteSchedulePeriodAction(id);
    if (!result.error) close();
    return result;
  }

  if (practitioners.length === 0) {
    return (
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Todavía no hay profesionales que pasen consulta. Dales de alta en{" "}
          <Link href="/users" className="text-primary underline">
            Usuarios
          </Link>
          {canStartPracticing && " o, si eres tú, actívalo aquí"}.
        </p>
        {canStartPracticing && <StartPracticingButton />}
      </div>
    );
  }

  return (
    <>
      <SettingsList className="max-w-2xl">
        {practitioners.map((p) => {
          const own = periods.filter(
            (period) => period.practitionerId === p.id,
          );
          return (
            <SettingsListRow
              key={p.id}
              title={p.name}
              detail={
                <>
                  <p>{summary(daysOf(p.id))}</p>
                  <OutsideHours days={daysOf(p.id)} clinicDays={clinicDays} />
                </>
              }
              actions={
                <EditAction
                  label={`Editar el horario de ${p.name}`}
                  onSelect={() =>
                    setEditing({ kind: "base", practitionerId: p.id })
                  }
                />
              }
            >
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
                      <div className="min-w-0">
                        <p className="text-sm">
                          <span className="font-medium">
                            {formatPeriodDates(period)}
                          </span>
                          <span className="text-muted-foreground">
                            {" "}
                            · {weekSummary(period.days)}
                          </span>
                        </p>
                        <OutsideHours
                          days={period.days}
                          clinicDays={clinicDays}
                        />
                      </div>
                      <EditAction
                        label={`Editar el turno de ${p.name}: ${formatPeriodDates(period)}`}
                        onSelect={() =>
                          setEditing({
                            kind: "period",
                            practitionerId: p.id,
                            period,
                          })
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
              <AddButton
                aria-label={`Añadir turno por fechas a ${p.name}`}
                onClick={() =>
                  setEditing({ kind: "period", practitionerId: p.id })
                }
              >
                Añadir turno por fechas
              </AddButton>
            </SettingsListRow>
          );
        })}
      </SettingsList>

      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) whenDiscardConfirmed(dirtyRef.current, () => close());
        }}
      >
        {editing && editingName && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            {editing.kind === "base" ? (
              <>
                <DialogHeader>
                  <DialogTitle>Horario de {editingName}</DialogTitle>
                  <DialogDescription>
                    {!ownDays &&
                      "Ahora sigue el horario de la clínica. Si cambias algo, tendrá el suyo propio y dejará de seguirlo. "}
                    Marca los días y horas en que pasa consulta, siempre dentro
                    del horario de la clínica. Sus turnos por fechas mandan
                    sobre este horario esos días.
                  </DialogDescription>
                </DialogHeader>
                <ScheduleForm
                  action={saveOwnDays.bind(null, editing.practitionerId)}
                  initialDays={ownDays ?? clinicDays}
                  clinicDays={clinicDays}
                  onDirtyChange={setDirty}
                  onSuccess={() =>
                    close(
                      unchangedRef.current
                        ? "Sin cambios: sigue el horario de la clínica."
                        : "Horario guardado.",
                    )
                  }
                />
                {ownDays && (
                  <div className="space-y-2 border-t pt-4">
                    <ConfirmActionButton
                      variant="outline"
                      label="Volver al horario de la clínica"
                      accessibleLabel={`Volver al horario de la clínica: ${editingName}`}
                      title={`¿${editingName} vuelve al horario de la clínica?`}
                      description="Se borra su horario propio. Sus turnos por fechas se quedan. Las citas que ya estén dadas no se mueven: te avisaremos de cuáles hay que recolocar."
                      confirm="Volver al horario de la clínica"
                      done="Vuelve a seguir el horario de la clínica."
                      onConfirm={() => reset(editing.practitionerId)}
                    />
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
                  submitLabel="Guardar turno"
                  onDirtyChange={setDirty}
                  onSuccess={() => close("Turno guardado.")}
                >
                  <PeriodDates period={editing.period} todayKey={todayKey} />
                </ScheduleForm>
                {editing.period && (
                  <div className="space-y-2 border-t pt-4">
                    <ConfirmActionButton
                      variant="outline"
                      label="Quitar este turno"
                      accessibleLabel={`Quitar este turno de ${editingName}`}
                      title="¿Quitar este turno por fechas?"
                      description={`${editingName} vuelve a su horario de siempre esos días. Las citas que ya estén dadas no se mueven: te avisaremos de cuáles hay que recolocar.`}
                      confirm="Quitar"
                      done="Turno quitado."
                      destructive
                      onConfirm={() => removePeriod(editing.period!.id)}
                    />
                  </div>
                )}
              </>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

function EditAction({
  label,
  onSelect,
}: {
  label: string;
  onSelect: () => void;
}) {
  return (
    <RowActions
      actions={[
        {
          id: "edit",
          label,
          visibleLabel: "Editar",
          icon: <PencilIcon />,
          onSelect,
        },
      ]}
    />
  );
}

function OutsideHours({
  days,
  clinicDays,
}: {
  days: DaySchedule[] | undefined;
  clinicDays: DaySchedule[];
}) {
  const outside = hoursOutsideClinic(days ?? [], clinicDays);
  if (outside.length === 0) return null;
  return (
    <p className="text-sm text-warning">
      Sin citas porque la clínica no abre: {weekSummary(outside)}.
    </p>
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
