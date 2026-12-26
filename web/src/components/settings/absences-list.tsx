"use client";

import {
  useActionState,
  useEffect,
  useId,
  useState,
  useTransition,
} from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createAbsenceAction,
  deleteAbsenceAction,
} from "@/lib/actions/settings";
import { parseDateKey } from "@/lib/calendar-grid";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { useGuardedDialog, useSavedFormGuard } from "@/lib/unsaved-changes";
import type { AbsenceDetail } from "@/lib/types";
import type { PractitionerName } from "./practitioner-schedules-list";

function formatDay(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatPeriod(absence: AbsenceDetail): string {
  const days =
    absence.startsOn === absence.endsOn
      ? formatDay(absence.startsOn)
      : `Del ${formatDay(absence.startsOn)} al ${formatDay(absence.endsOn)}`;
  return absence.startTime
    ? `${days}, de ${absence.startTime} a ${absence.endTime}`
    : days;
}

export function AbsencesList({
  practitioners,
  absences,
  todayKey,
  fixedPractitioner,
}: {
  practitioners: PractitionerName[];
  absences: AbsenceDetail[];
  todayKey: string;
  // En la página de un usuario: todas son suyas y no se pregunta quién.
  fixedPractitioner?: PractitionerName;
}) {
  const adding = useGuardedDialog();
  const who = (id: string | null) =>
    id === null
      ? "Toda la clínica"
      : (practitioners.find((p) => p.id === id)?.name ??
        "Profesional que ya no pasa consulta");

  return (
    <div className="max-w-2xl space-y-4">
      {absences.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no hay ninguna. En las fechas que añadas no se podrán dar
          citas.
        </p>
      ) : (
        <ul className="divide-y">
          {absences.map((absence) => (
            <li
              key={absence.id}
              className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {who(absence.practitionerId)}
                </p>
                <p className="text-sm break-words text-muted-foreground">
                  {formatPeriod(absence)}
                  {absence.reason && ` · ${absence.reason}`}
                </p>
              </div>
              <DeleteAbsenceButton
                id={absence.id}
                label={`${who(absence.practitionerId)}, ${formatPeriod(absence)}`}
              />
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding.open} onOpenChange={adding.onOpenChange}>
        <DialogTrigger asChild>
          <Button variant="outline">Añadir</Button>
        </DialogTrigger>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Vacaciones o ausencia
              {fixedPractitioner && ` de ${fixedPractitioner.name}`}
            </DialogTitle>
            <DialogDescription>
              Las citas que ya estén dadas no se mueven: te avisaremos de cuáles
              hay que recolocar.
            </DialogDescription>
          </DialogHeader>
          <AbsenceForm
            practitioners={practitioners}
            fixedPractitioner={fixedPractitioner}
            todayKey={todayKey}
            onDirtyChange={adding.setDirty}
            onSuccess={() => {
              adding.close();
              toast.success("Ausencia guardada.");
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AbsenceForm({
  practitioners,
  fixedPractitioner,
  todayKey,
  onSuccess,
  onDirtyChange,
}: {
  practitioners: PractitionerName[];
  fixedPractitioner?: PractitionerName;
  todayKey: string;
  onSuccess: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [state, formAction, pending] = useActionState(createAbsenceAction, {});
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [partial, setPartial] = useState(false);
  const id = useId();

  const guard = useSavedFormGuard(state.success ? state : null, onDirtyChange);

  useEffect(() => {
    if (state.success) onSuccess();
    // Solo al llegar una respuesta, no cuando cambia la función.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      {...guard.formProps}
      onSubmit={keepValuesOnSubmit(formAction)}
      className="grid gap-4"
    >
      {fixedPractitioner ? (
        <input
          type="hidden"
          name="practitionerId"
          value={fixedPractitioner.id}
        />
      ) : (
        <div className="space-y-2">
          <Label htmlFor={`${id}-who`}>Quién</Label>
          <select
            id={`${id}-who`}
            name="practitionerId"
            defaultValue=""
            disabled={pending}
            className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
          >
            <option value="">Toda la clínica</option>
            {practitioners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-6 space-y-2">
          <Label htmlFor={`${id}-from`}>Primer día</Label>
          <Input
            id={`${id}-from`}
            name="startsOn"
            type="date"
            min={todayKey}
            value={startsOn}
            onChange={(e) => {
              const value = e.target.value;
              setStartsOn(value);
              // Lo normal es un solo día, o que el último venga después.
              if (value && (!endsOn || endsOn < value)) setEndsOn(value);
            }}
            required
            disabled={pending}
          />
        </div>
        <div className="col-span-6 space-y-2">
          <Label htmlFor={`${id}-to`}>Último día</Label>
          <Input
            id={`${id}-to`}
            name="endsOn"
            type="date"
            min={startsOn || todayKey}
            value={endsOn}
            onChange={(e) => setEndsOn(e.target.value)}
            required
            disabled={pending}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${id}-partial`}
          checked={partial}
          onCheckedChange={(checked) => setPartial(checked === true)}
          disabled={pending}
        />
        <Label htmlFor={`${id}-partial`} className="font-normal">
          Solo unas horas
        </Label>
      </div>
      {partial && (
        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-6 space-y-2">
            <Label htmlFor={`${id}-start`}>Desde las</Label>
            <Input
              id={`${id}-start`}
              name="startTime"
              type="time"
              required
              disabled={pending}
            />
          </div>
          <div className="col-span-6 space-y-2">
            <Label htmlFor={`${id}-end`}>Hasta las</Label>
            <Input
              id={`${id}-end`}
              name="endTime"
              type="time"
              required
              disabled={pending}
            />
          </div>
          {startsOn !== endsOn && (
            <p className="col-span-12 text-sm text-muted-foreground">
              Se aplica a esas horas de cada uno de los días.
            </p>
          )}
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor={`${id}-reason`}>Motivo (opcional)</Label>
        <Input
          id={`${id}-reason`}
          name="reason"
          maxLength={120}
          disabled={pending}
        />
        <p className="text-sm text-muted-foreground">
          Solo lo ve administración.
        </p>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}

function DeleteAbsenceButton({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteAbsenceAction(id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success("Ausencia eliminada.");
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(undefined);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Eliminar: ${label}`}
          className="text-destructive hover:text-destructive"
        >
          <TrashIcon />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Eliminar esta ausencia?</DialogTitle>
          <DialogDescription>
            {label}. Se podrán volver a dar citas en esas fechas.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Volver
          </Button>
          <Button variant="destructive" disabled={pending} onClick={remove}>
            {pending ? "Eliminando..." : "Eliminar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
