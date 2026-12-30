"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { PencilIcon, TrashIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { AddButton } from "@/components/ui/add-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RowActions } from "@/components/ui/row-actions";
import {
  archiveAppointmentTypeAction,
  saveAppointmentTypeAction,
} from "@/lib/actions/settings";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { useGuardedDialog, useSavedFormGuard } from "@/lib/unsaved-changes";
import type { AppointmentType } from "@/lib/types";
import { ConfirmActionButton } from "./confirm-action-button";
import { SettingsList, SettingsListRow } from "./settings-list";
import type { PractitionerName } from "./practitioner-schedules-list";

// El catálogo de tipos de cita de la clínica: lo ofrece la Agenda al dar una
// cita (con su duración, que se puede cambiar) y WhatsApp, los marcados.
export function AppointmentTypesList({
  types,
  practitioners,
}: {
  types: AppointmentType[];
  practitioners: PractitionerName[];
}) {
  const adding = useGuardedDialog();
  const who = (type: AppointmentType) =>
    type.practitionerIds.length === 0
      ? "Cualquier profesional"
      : type.practitionerIds
          .map(
            (id) =>
              practitioners.find((p) => p.id === id)?.name ??
              "Profesional que ya no pasa consulta",
          )
          .join(", ");

  return (
    <div className="max-w-2xl space-y-4">
      {types.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no hay ninguno. Al dar una cita se podrá elegir el tipo, y con
          él su duración y quién la atiende.
        </p>
      ) : (
        <SettingsList>
          {types.map((type) => (
            <SettingsListRow
              key={type.id}
              title={type.name}
              detail={
                <>
                  {type.durationMinutes} min · {who(type)}
                  {type.whatsapp && " · Se reserva por WhatsApp"}
                </>
              }
              actions={
                <TypeActions type={type} practitioners={practitioners} />
              }
            />
          ))}
        </SettingsList>
      )}
      <Dialog open={adding.open} onOpenChange={adding.onOpenChange}>
        <DialogTrigger asChild>
          <AddButton>Añadir tipo de cita</AddButton>
        </DialogTrigger>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo tipo de cita</DialogTitle>
            <DialogDescription>
              Al elegirlo, la cita toma su duración; se puede cambiar a mano.
            </DialogDescription>
          </DialogHeader>
          <TypeForm
            practitioners={practitioners}
            onDirtyChange={adding.setDirty}
            onSuccess={() => {
              adding.close();
              toast.success("Tipo de cita añadido.");
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TypeForm({
  type,
  practitioners,
  onSuccess,
  onDirtyChange,
}: {
  type?: AppointmentType;
  practitioners: PractitionerName[];
  onSuccess: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [state, formAction, pending] = useActionState(
    saveAppointmentTypeAction.bind(null, type?.id ?? null),
    {},
  );
  const guard = useSavedFormGuard(state.success ? state : null, onDirtyChange);
  const id = useId();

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
        <Label htmlFor={`${id}-name`}>Nombre</Label>
        <Input
          id={`${id}-name`}
          name="name"
          defaultValue={type?.name}
          maxLength={60}
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-duration`}>Duración por defecto (minutos)</Label>
        <Input
          id={`${id}-duration`}
          name="durationMinutes"
          type="number"
          inputMode="numeric"
          min={5}
          max={480}
          step={5}
          defaultValue={type?.durationMinutes ?? 30}
          required
          disabled={pending}
          className="w-32"
        />
      </div>
      <fieldset disabled={pending} className="space-y-2">
        <legend className="text-sm font-medium">Quién lo atiende</legend>
        <p className="text-sm text-muted-foreground">
          Sin marcar ninguno, cualquier profesional.
        </p>
        {practitioners.map((p) => (
          <label key={p.id} className="flex min-h-8 items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="practitionerIds"
              value={p.id}
              defaultChecked={type?.practitionerIds.includes(p.id)}
              className="size-4 accent-primary"
            />
            {p.name}
          </label>
        ))}
      </fieldset>
      <label className="flex min-h-8 items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="whatsapp"
          defaultChecked={type?.whatsapp}
          disabled={pending}
          className="size-4 accent-primary"
        />
        Se reserva por WhatsApp
      </label>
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

function TypeActions({
  type,
  practitioners,
}: {
  type: AppointmentType;
  practitioners: PractitionerName[];
}) {
  const editing = useGuardedDialog();
  const [archiving, setArchiving] = useState(false);
  return (
    <>
      <RowActions
        overflowLabel={`Más acciones: ${type.name}`}
        actions={[
          {
            id: "edit",
            label: `Editar: ${type.name}`,
            visibleLabel: "Editar",
            icon: <PencilIcon />,
            onSelect: () => editing.onOpenChange(true),
          },
          {
            id: "archive",
            label: `Quitar: ${type.name}`,
            menuLabel: "Quitar",
            icon: <TrashIcon />,
            onSelect: () => setArchiving(true),
            destructive: true,
            overflowOnly: true,
          },
        ]}
      />
      <Dialog open={editing.open} onOpenChange={editing.onOpenChange}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar tipo de cita</DialogTitle>
            <DialogDescription>
              Las citas ya dadas conservan su duración.
            </DialogDescription>
          </DialogHeader>
          <TypeForm
            type={type}
            practitioners={practitioners}
            onDirtyChange={editing.setDirty}
            onSuccess={() => {
              editing.close();
              toast.success("Tipo de cita guardado.");
            }}
          />
        </DialogContent>
      </Dialog>
      <ConfirmActionButton
        open={archiving}
        onOpenChange={setArchiving}
        title={`¿Quitar «${type.name}»?`}
        description={`Ya no se podrá elegir al dar una cita${type.whatsapp ? " ni por WhatsApp" : ""}. Las citas que ya lo tienen lo conservan.`}
        confirm="Quitar"
        done="Tipo de cita quitado."
        destructive
        onConfirm={() => archiveAppointmentTypeAction(type.id)}
      />
    </>
  );
}
