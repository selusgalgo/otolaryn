"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  useUnsavedChangesWarning,
  whenDiscardConfirmed,
} from "@/lib/unsaved-changes";

// El formulario de un texto suelto de la ficha (alergias, medicación): el
// cuadro, «Guardar» y «Cancelar». Se monta al editar, con lo que hay guardado.
export function TextFieldForm({
  label,
  value,
  action,
  pending,
  error,
  onCancel,
}: {
  label: string;
  value: string | null;
  action: (data: FormData) => void;
  pending: boolean;
  error?: string;
  onCancel: () => void;
}) {
  const saved = value ?? "";
  const [draft, setDraft] = useState(saved);
  useUnsavedChangesWarning(draft !== saved);
  return (
    <form action={action} className="space-y-3">
      <Textarea
        name="value"
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        disabled={pending}
        rows={3}
        className="bg-background"
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Guardando..." : "Guardar"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => whenDiscardConfirmed(draft !== saved, onCancel)}
          disabled={pending}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
