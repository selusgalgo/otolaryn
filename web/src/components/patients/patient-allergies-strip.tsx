"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { ALLERGY_TONE } from "@/components/patients/patient-clinical-header";
import { TextFieldForm } from "@/components/patients/text-field-form";
import { Button } from "@/components/ui/button";
import {
  setDrugAllergiesStatusAction,
  updatePatientTextFieldAction,
  type PatientFormState,
} from "@/lib/actions/patients";
import { allergiesDisplay } from "@/lib/patient-clinical-summary";
import type { DrugAllergiesStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const initialState: PatientFormState = {};

function StatusButton({
  patientId,
  status,
  label,
}: {
  patientId: string;
  status: "sin_alergias" | "sin_preguntar";
  label: string;
}) {
  const [state, formAction, pending] = useActionState(
    setDrugAllergiesStatusAction.bind(null, patientId, status),
    initialState,
  );
  return (
    <form action={formAction}>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Guardando..." : label}
      </Button>
      {state.error && (
        <p role="alert" className="mt-1 text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}

// Las alergias del paciente, lo primero de lo clínico y fijas arriba al bajar
// por la ficha: registradas (en rojo), «Sin alergias conocidas» con su fecha o
// «Sin preguntar». Se contestan y se corrigen aquí mismo. El texto nunca se
// recorta: si es muy largo, se desplaza dentro de la franja.
export function PatientAllergiesStrip({
  patientId,
  value,
  status,
  reviewedAt,
}: {
  patientId: string;
  value: string | null;
  status: DrugAllergiesStatus;
  reviewedAt: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(
    updatePatientTextFieldAction.bind(null, patientId, "drugAllergies"),
    initialState,
  );
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const wasEditing = useRef(false);

  useEffect(() => {
    if (!state.success) return;
    toast.success("Alergias guardadas.");
    setEditing(false);
  }, [state]);

  // «Editar» y el formulario se sustituyen uno a otro: el foco va detrás.
  useEffect(() => {
    if (editing) formRef.current?.querySelector("textarea")?.focus();
    else if (wasEditing.current) editButtonRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const display = allergiesDisplay({
    drugAllergies: value,
    drugAllergiesStatus: status,
    drugAllergiesReviewedAt: reviewedAt,
  });
  const Icon =
    display.tone === "ok" ? CheckCircleIcon : ExclamationTriangleIcon;

  return (
    <section
      aria-label="Alergias medicamentosas"
      data-tone={display.tone}
      className={cn(
        "rounded-xl border px-4 py-3 text-sm shadow-sm",
        ALLERGY_TONE[display.tone],
        // Opaca: por debajo pasa la ficha.
        display.tone === "ok" && "bg-card",
        !editing && "sticky top-0 z-20 md:top-2",
      )}
    >
      {editing ? (
        <div ref={formRef} className="space-y-2 text-foreground">
          <p className="font-semibold">Alergias medicamentosas</p>
          <TextFieldForm
            label="Alergias medicamentosas"
            value={value}
            action={formAction}
            pending={pending}
            error={state.error}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
            <Icon aria-hidden className="h-lh w-5 shrink-0" />
            <div className="max-h-[30vh] min-w-0 overflow-y-auto">
              <span className="font-medium">
                {display.tone === "alert" ? "Alergias: " : "Alergias · "}
              </span>
              <span
                className={cn(
                  "break-words whitespace-pre-line",
                  display.tone === "ok" ? "font-medium" : "font-bold",
                )}
              >
                {display.text}
              </span>
              {display.detail && (
                <p
                  className={
                    display.tone === "ok" ? "text-muted-foreground" : undefined
                  }
                >
                  {display.detail}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-start gap-2 text-foreground">
            {display.tone === "unknown" && (
              <StatusButton
                patientId={patientId}
                status="sin_alergias"
                label="Sin alergias conocidas"
              />
            )}
            {display.tone === "ok" && (
              <StatusButton
                patientId={patientId}
                status="sin_preguntar"
                label="Marcar como «Sin preguntar»"
              />
            )}
            <Button
              ref={editButtonRef}
              size="sm"
              variant="outline"
              aria-label={
                display.tone === "alert" ? "Editar las alergias" : undefined
              }
              onClick={() => setEditing(true)}
            >
              {display.tone === "alert" ? "Editar" : "Anotar alergia"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
