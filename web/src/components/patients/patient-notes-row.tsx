"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ClinicalDataRow } from "@/components/patients/clinical-data-row";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import {
  updatePatientNotesAction,
  type PatientFormState,
} from "@/lib/actions/patients";
import { toast } from "sonner";
import {
  whenDiscardConfirmed,
  useUnsavedChangesWarning,
} from "@/lib/unsaved-changes";
import { useFieldErrors } from "@/lib/use-field-errors";
import { stripHtml } from "@/lib/utils";

interface PatientNotesRowProps {
  patientId: string;
  notes: string | null;
}

const initialState: PatientFormState = {};

export function PatientNotesRow({ patientId, notes }: PatientNotesRowProps) {
  const [editing, setEditing] = useState(false);
  const labelId = useId();
  const [draft, setDraft] = useState(notes ?? "");
  const draftRef = useRef(draft);
  const isDirty = draft !== (notes ?? "");
  const boundUpdate = updatePatientNotesAction.bind(null, patientId);
  const [state, formAction, pending] = useActionState(
    boundUpdate,
    initialState,
  );
  useUnsavedChangesWarning(editing && isDirty);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldErrors = useFieldErrors(formRef, state.fieldErrors);

  useEffect(() => {
    if (state.success) {
      toast.success("Resumen clínico guardado.");
      setEditing(false);
    }
  }, [state]);

  function cancelEditing() {
    whenDiscardConfirmed(draftRef.current !== (notes ?? ""), () =>
      setEditing(false),
    );
  }

  return (
    <ClinicalDataRow
      title="Resumen clínico"
      empty={!stripHtml(notes ?? "").trim()}
      editing={editing}
      onEdit={() => {
        draftRef.current = notes ?? "";
        setDraft(notes ?? "");
        setEditing(true);
      }}
      form={
        <form ref={formRef} action={formAction} className="space-y-3">
          <input type="hidden" name="notes" value={draft} />
          <span id={labelId} className="sr-only">
            Resumen clínico
          </span>
          <RichTextEditor
            labelledBy={labelId}
            value={draft}
            onChange={(value) => {
              draftRef.current = value;
              setDraft(value);
            }}
            disabled={pending}
            autoFocus
          />
          {fieldErrors.notes && (
            <p className="text-xs text-destructive">{fieldErrors.notes}</p>
          )}
          {state.error && (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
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
              onClick={cancelEditing}
              disabled={pending}
            >
              Cancelar
            </Button>
          </div>
        </form>
      }
    >
      <RichTextContent html={notes} />
    </ClinicalDataRow>
  );
}
