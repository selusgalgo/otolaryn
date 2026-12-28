"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { ClinicalDataRow } from "@/components/patients/clinical-data-row";
import { TextFieldForm } from "@/components/patients/text-field-form";
import {
  updatePatientTextFieldAction,
  type PatientFormState,
} from "@/lib/actions/patients";

const initialState: PatientFormState = {};

// «Medicación actual» en los datos clínicos de la ficha: texto libre que se
// guarda solo, sin abrir el formulario completo del paciente.
export function PatientMedicationRow({
  patientId,
  value,
}: {
  patientId: string;
  value: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(
    updatePatientTextFieldAction.bind(null, patientId, "currentMedications"),
    initialState,
  );

  useEffect(() => {
    if (!state.success) return;
    toast.success("Medicación guardada.");
    setEditing(false);
  }, [state]);

  return (
    <ClinicalDataRow
      title="Medicación actual"
      empty={!value?.trim()}
      editing={editing}
      onEdit={() => setEditing(true)}
      form={
        <TextFieldForm
          label="Medicación actual"
          value={value}
          action={formAction}
          pending={pending}
          error={state.error}
          onCancel={() => setEditing(false)}
        />
      }
    >
      <p className="break-words whitespace-pre-line">{value}</p>
    </ClinicalDataRow>
  );
}
