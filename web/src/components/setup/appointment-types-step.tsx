"use client";

import { useId, useState } from "react";
import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { AppointmentTypesList } from "@/components/settings/appointment-types-list";
import type { PractitionerName } from "@/components/settings/practitioner-schedules-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  confirmSetupStepAction,
  saveProposedTypesAction,
} from "@/lib/actions/setup-assistant";
import type { AppointmentType } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/unsaved-changes";
import { StepFooter, useStepSave, type StepLinks } from "./step-footer";

const PROPOSED = [
  { id: 0, name: "Primera visita", minutes: "30" },
  { id: 1, name: "Revisión", minutes: "15" },
];

export function AppointmentTypesStep({
  types,
  practitioners,
  links,
}: {
  types: AppointmentType[];
  practitioners: PractitionerName[];
  links: StepLinks;
}) {
  const { error, pending, save } = useStepSave(links.next);
  if (types.length === 0) return <ProposedTypes links={links} />;
  return (
    <div className="space-y-6">
      <AppointmentTypesList types={types} practitioners={practitioners} />
      <StepFooter
        previous={links.previous}
        pending={pending}
        error={error}
        label="Continuar"
        onContinue={() =>
          save(() => confirmSetupStepAction("appointment-types"))
        }
      />
    </div>
  );
}

// Una clínica nueva no tiene ninguno: se proponen los dos de siempre y no se
// crea nada hasta que se guarda.
function ProposedTypes({ links }: { links: StepLinks }) {
  const [rows, setRows] = useState(PROPOSED);
  const [touched, setTouched] = useState(false);
  const { error, pending, save } = useStepSave(links.next);
  const id = useId();
  useUnsavedChangesWarning(touched && !pending);

  function change(next: typeof PROPOSED) {
    setTouched(true);
    setRows(next);
  }

  function update(rowId: number, patch: { name?: string; minutes?: string }) {
    change(rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save(() =>
          saveProposedTypesAction(
            rows.map((row) => ({
              name: row.name,
              durationMinutes: Number(row.minutes),
            })),
          ),
        );
      }}
      className="space-y-6"
    >
      <p className="text-sm text-muted-foreground">
        Te proponemos los más habituales. Cambia el nombre o la duración, o
        quita los que no uses.
      </p>
      <ul className="space-y-4">
        {rows.map((row, index) => (
          <li key={row.id} className="flex items-end gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor={`${id}-name-${row.id}`}>
                Nombre<span className="sr-only"> del tipo {index + 1}</span>
              </Label>
              <Input
                id={`${id}-name-${row.id}`}
                value={row.name}
                maxLength={60}
                disabled={pending}
                onChange={(e) => update(row.id, { name: e.target.value })}
              />
            </div>
            <div className="w-24 shrink-0 space-y-2">
              <Label htmlFor={`${id}-minutes-${row.id}`}>
                Minutos<span className="sr-only"> del tipo {index + 1}</span>
              </Label>
              <Input
                id={`${id}-minutes-${row.id}`}
                type="number"
                inputMode="numeric"
                min={5}
                max={480}
                step={5}
                value={row.minutes}
                disabled={pending}
                onChange={(e) => update(row.id, { minutes: e.target.value })}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={pending}
              aria-label={`Quitar ${row.name || `el tipo ${index + 1}`}`}
              onClick={() => change(rows.filter((r) => r.id !== row.id))}
            >
              <XMarkIcon />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() =>
          change([
            ...rows,
            {
              id: Math.max(-1, ...rows.map((row) => row.id)) + 1,
              name: "",
              minutes: "30",
            },
          ])
        }
      >
        <PlusIcon data-icon="inline-start" />
        Añadir otro
      </Button>
      <StepFooter previous={links.previous} pending={pending} error={error} />
    </form>
  );
}
