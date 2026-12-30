"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppointmentDefaultsFormState } from "@/lib/actions/settings";
import {
  MAX_DURATION,
  MAX_DURATION_OPTIONS,
  MIN_DURATION,
  isValidDuration,
} from "@/lib/appointment-durations";
import type { AppointmentDefaults } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/unsaved-changes";

interface AppointmentDefaultsFormProps {
  action: (
    prevState: AppointmentDefaultsFormState,
    formData: FormData,
  ) => Promise<AppointmentDefaultsFormState>;
  initialDefaults: AppointmentDefaults;
}

const initialState: AppointmentDefaultsFormState = {};

// Las duraciones que se ofrecen como botones al dar una cita, y cuál sale
// elegida. Nada se guarda hasta pulsar Guardar.
export function AppointmentDefaultsForm({
  action,
  initialDefaults,
}: AppointmentDefaultsFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [options, setOptions] = useState(initialDefaults.durationOptions);
  const [defaultMinutes, setDefaultMinutes] = useState(
    initialDefaults.defaultDurationMinutes,
  );
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  // Con cambios posteriores, el «Guardado.» de antes ya no es verdad.
  const [edited, setEdited] = useState(false);
  // Lo último que confirmó el servidor, para avisar al salir con cambios.
  const [saved, setSaved] = useState(initialDefaults);
  const submittedRef = useRef(initialDefaults);
  useEffect(() => {
    if (state.success) setSaved(submittedRef.current);
  }, [state]);
  useUnsavedChangesWarning(
    defaultMinutes !== saved.defaultDurationMinutes ||
      options.join() !== saved.durationOptions.join() ||
      draft.trim() !== "",
  );

  // La lista con la duración escrita, o null si no se puede añadir.
  function addDraft(): number[] | null {
    const minutes = Number(draft);
    const error = !isValidDuration(minutes)
      ? `Escribe un número entero entre ${MIN_DURATION} y ${MAX_DURATION}.`
      : options.includes(minutes)
        ? `${minutes} min ya está en la lista.`
        : options.length >= MAX_DURATION_OPTIONS
          ? `Como mucho puede haber ${MAX_DURATION_OPTIONS} duraciones.`
          : null;
    setDraftError(error);
    if (error) return null;
    const next = [...options, minutes].sort((a, b) => a - b);
    setOptions(next);
    setDraft("");
    setEdited(true);
    return next;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Una duración escrita y sin añadir también se quería guardar.
    const toSave = draft.trim() ? addDraft() : options;
    if (!toSave) return;
    const formData = new FormData();
    formData.set("defaultDurationMinutes", String(defaultMinutes));
    for (const minutes of toSave) {
      formData.append("durationOptions", String(minutes));
    }
    setEdited(false);
    submittedRef.current = {
      defaultDurationMinutes: defaultMinutes,
      durationOptions: toSave,
    };
    startTransition(() => formAction(formData));
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid max-w-md gap-4">
      <fieldset disabled={pending} className="space-y-2">
        <legend className="float-left w-full text-sm font-medium text-muted-foreground">
          Duraciones al dar una cita
        </legend>
        <p className="clear-both text-xs text-muted-foreground">
          Salen como botones en la Agenda y en «Nueva cita». Marca la que
          quieres que aparezca elegida; en cada cita se puede cambiar.
        </p>
        <ul className="divide-y divide-border/60 rounded-lg bg-muted/50">
          {options.map((minutes) => {
            const isDefault = minutes === defaultMinutes;
            return (
              <li key={minutes} className="flex items-center gap-2 pr-2 pl-4">
                <label className="flex min-h-12 flex-1 cursor-pointer items-center gap-3 text-sm font-medium">
                  <input
                    type="radio"
                    name="defaultDurationMinutes"
                    value={minutes}
                    checked={isDefault}
                    onChange={() => {
                      setDefaultMinutes(minutes);
                      setEdited(true);
                    }}
                    className="size-4 accent-primary"
                  />
                  {minutes} min
                  {isDefault && (
                    <span className="text-xs font-normal text-muted-foreground">
                      Por defecto
                    </span>
                  )}
                </label>
                {/* La de por defecto no se puede quitar: antes hay que marcar
                    otra. */}
                {!isDefault && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Quitar ${minutes} min`}
                    onClick={() => {
                      setOptions(options.filter((m) => m !== minutes));
                      setDraftError(null);
                      setEdited(true);
                    }}
                  >
                    <XMarkIcon className="size-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="newDuration">Añadir duración (minutos)</Label>
        <div className="flex gap-2">
          <Input
            id="newDuration"
            type="number"
            min={MIN_DURATION}
            max={MAX_DURATION}
            step={5}
            className="w-28"
            value={draft}
            disabled={pending}
            aria-invalid={draftError ? true : undefined}
            aria-describedby={draftError ? "newDuration-error" : undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              setDraftError(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addDraft();
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={addDraft}
          >
            <PlusIcon data-icon="inline-start" />
            Añadir
          </Button>
        </div>
        {draftError && (
          <p
            id="newDuration-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {draftError}
          </p>
        )}
      </div>

      {state.error && !edited && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.success && !edited && !pending && (
        <p role="status" className="text-sm text-success">
          Guardado.
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}
