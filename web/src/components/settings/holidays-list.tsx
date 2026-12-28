"use client";

import {
  useActionState,
  useEffect,
  useId,
  useState,
  useTransition,
} from "react";
import {
  ChevronRightIcon,
  PencilSquareIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { NativeSelect } from "@/components/ui/native-select";
import {
  deleteHolidayAction,
  saveHolidayAction,
  setHolidayRegionAction,
} from "@/lib/actions/settings";
import { parseDateKey } from "@/lib/calendar-grid";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { useGuardedDialog, useSavedFormGuard } from "@/lib/unsaved-changes";
import type { Holiday, HolidaySettings } from "@/lib/types";

const SCOPE_LABEL: Record<Holiday["scope"], string> = {
  national: "Nacional",
  regional: "Autonómico",
  local: "Local",
};

function formatDay(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function byYear(holidays: Holiday[]): [string, Holiday[]][] {
  const groups = new Map<string, Holiday[]>();
  for (const holiday of holidays) {
    const year = holiday.date.slice(0, 4);
    groups.set(year, [...(groups.get(year) ?? []), holiday]);
  }
  return [...groups.entries()];
}

// Festivos de la clínica: los nacionales y los de su comunidad salen del
// calendario oficial y se pueden cambiar; los locales se añaden a mano. Un
// festivo cierra la clínica ese día en la Agenda y en WhatsApp.
export function HolidaysList({
  settings,
  todayKey,
}: {
  settings: HolidaySettings;
  todayKey: string;
}) {
  const adding = useGuardedDialog();
  const groups = byYear(settings.holidays);

  return (
    <div className="max-w-2xl space-y-6">
      <RegionForm settings={settings} />
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay festivos a partir de hoy.
        </p>
      ) : (
        <div className="divide-y rounded-lg border">
          {groups.map(([year, holidays]) => (
            <details key={year} className="group px-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                <ChevronRightIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
                />
                Festivos de {year}{" "}
                <span className="font-normal text-muted-foreground">
                  ({holidays.length})
                </span>
              </summary>
              <ul className="divide-y pb-2">
                {holidays.map((holiday) => (
                  <li
                    key={holiday.id}
                    className="flex items-center justify-between gap-4 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">
                        {holiday.name}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        <span className="first-letter:uppercase">
                          {formatDay(holiday.date)}
                        </span>
                        {" · "}
                        {SCOPE_LABEL[holiday.scope]}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <EditHolidayButton
                        holiday={holiday}
                        todayKey={todayKey}
                      />
                      <DeleteHolidayButton holiday={holiday} />
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
      <Dialog open={adding.open} onOpenChange={adding.onOpenChange}>
        <DialogTrigger asChild>
          <Button variant="outline">Añadir festivo local</Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Festivo local</DialogTitle>
            <DialogDescription>
              Las fiestas del municipio no vienen en el calendario oficial. Ese
              día la clínica queda cerrada.
            </DialogDescription>
          </DialogHeader>
          <HolidayForm
            todayKey={todayKey}
            onDirtyChange={adding.setDirty}
            onSuccess={() => {
              adding.close();
              toast.success("Festivo añadido.");
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RegionForm({ settings }: { settings: HolidaySettings }) {
  const [state, formAction, pending] = useActionState(
    setHolidayRegionAction,
    {},
  );
  const id = useId();

  useEffect(() => {
    if (state.success) toast.success("Festivos oficiales cargados.");
  }, [state]);

  return (
    <form
      onSubmit={keepValuesOnSubmit(formAction)}
      className="space-y-2"
      aria-describedby={`${id}-help`}
    >
      <Label htmlFor={`${id}-region`}>Comunidad autónoma</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <NativeSelect
          id={`${id}-region`}
          name="region"
          defaultValue={settings.region ?? ""}
          disabled={pending}
          className="sm:max-w-xs"
        >
          <option value="">Solo los nacionales</option>
          {settings.regions.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </NativeSelect>
        <Button
          type="submit"
          variant="outline"
          disabled={pending}
          className="w-fit"
        >
          {pending ? "Cargando..." : "Cargar festivos oficiales"}
        </Button>
      </div>
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        Carga desde hoy los festivos nacionales y los de la comunidad
        {settings.officialYears.length > 0 &&
          ` (${settings.officialYears.join(" y ")})`}
        , según el BOE. Los nacionales y autonómicos que hubieras cambiado
        vuelven a ser los oficiales; los locales se mantienen.
      </p>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}

function HolidayForm({
  holiday,
  todayKey,
  onSuccess,
  onDirtyChange,
}: {
  holiday?: Holiday;
  todayKey: string;
  onSuccess: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [state, formAction, pending] = useActionState(
    saveHolidayAction.bind(null, holiday?.id ?? null),
    {},
  );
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
      <div className="space-y-2">
        <Label htmlFor={`${id}-date`}>Día</Label>
        <Input
          id={`${id}-date`}
          name="date"
          type="date"
          min={todayKey}
          defaultValue={holiday?.date}
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Nombre</Label>
        <Input
          id={`${id}-name`}
          name="name"
          defaultValue={holiday?.name}
          maxLength={120}
          required
          disabled={pending}
        />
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

function EditHolidayButton({
  holiday,
  todayKey,
}: {
  holiday: Holiday;
  todayKey: string;
}) {
  const dialog = useGuardedDialog();
  return (
    <Dialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Cambiar: ${holiday.name}`}
        >
          <PencilSquareIcon />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cambiar festivo</DialogTitle>
          <DialogDescription>
            {holiday.scope === "local"
              ? "Festivo local."
              : "Si vuelves a cargar los festivos oficiales, este volverá a ser como dice el BOE."}
          </DialogDescription>
        </DialogHeader>
        <HolidayForm
          holiday={holiday}
          todayKey={todayKey}
          onDirtyChange={dialog.setDirty}
          onSuccess={() => {
            dialog.close();
            toast.success("Festivo guardado.");
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function DeleteHolidayButton({ holiday }: { holiday: Holiday }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteHolidayAction(holiday.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success("Festivo eliminado.");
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
          aria-label={`Eliminar: ${holiday.name}`}
          className="text-destructive hover:text-destructive"
        >
          <TrashIcon />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Eliminar este festivo?</DialogTitle>
          <DialogDescription>
            {holiday.name}, {formatDay(holiday.date)}. Ese día se podrán volver
            a dar citas.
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
