"use client";

import { useId, useState } from "react";
import { AskAllergies } from "@/components/patients/ask-allergies";
import { Button } from "@/components/ui/button";
import {
  allergiesDisplay,
  type PatientClinicalSummary,
} from "@/lib/patient-clinical-summary";
import { calculateAge, cn } from "@/lib/utils";

// Con más texto que esto, medicación y antecedentes se recortan a dos líneas
// hasta pulsar «Ver todo» (sobre todo por el móvil: la cabecera no puede
// comerse la pantalla del formulario). Las alergias nunca se recortan.
const LONG_TEXT = 80;

export const ALLERGY_TONE = {
  alert:
    "border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
  unknown:
    "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  ok: "border-border bg-muted/40 text-foreground",
} as const;

function ageLabel(dateOfBirth: string | null): string {
  if (!dateOfBirth) return "Edad sin indicar";
  const age = calculateAge(dateOfBirth);
  if (Number.isNaN(age)) return "Edad sin indicar";
  return age === 1 ? "1 año" : `${age} años`;
}

function antecedentesText(summary: PatientClinicalSummary): string {
  const parts: string[] = [];
  if (summary.personalAntecedentes.length > 0) {
    parts.push(summary.personalAntecedentes.join(", "));
  }
  if (summary.familyAntecedentes.length > 0) {
    parts.push(`Familiares: ${summary.familyAntecedentes.join(", ")}`);
  }
  return parts.join(". ");
}

// Cabecera de la consulta, siempre a la vista al crearla y al editarla:
// nombre, edad, alergias (con su estado: registradas, «Sin alergias
// conocidas» con fecha, o «Sin preguntar»), medicación actual y antecedentes.
// No cruza el tratamiento con las alergias ni avisa sola. Con patientId (al
// escribir la consulta), «Sin preguntar» se contesta aquí mismo.
// Quien la usa decide dónde se queda fija (className).
export function PatientClinicalHeader({
  summary,
  patientId,
  className,
}: {
  summary: PatientClinicalSummary;
  patientId?: string;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const allergies = allergiesDisplay(summary);
  const medication = summary.currentMedications?.trim() ?? "";
  const antecedentes = antecedentesText(summary);
  const expandable =
    medication.length > LONG_TEXT || antecedentes.length > LONG_TEXT;
  const clamp = expandable && !expanded ? "line-clamp-2" : undefined;

  return (
    <section
      aria-label="Datos clínicos del paciente"
      className={cn(
        "rounded-lg border bg-card p-3 text-sm shadow-sm",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="font-semibold text-foreground">
          {summary.name}
          <span className="ml-2 font-normal text-muted-foreground">
            {ageLabel(summary.dateOfBirth)}
          </span>
        </p>
        {expandable && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "Ver menos" : "Ver todo"}
          </Button>
        )}
      </div>
      <dl id={detailsId} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div
          className={cn(
            "rounded-md border px-2 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            ALLERGY_TONE[allergies.tone],
          )}
          tabIndex={-1}
          data-allergies-box
          data-testid="header-allergies"
          data-tone={allergies.tone}
        >
          <dt className="text-xs font-medium">Alergias</dt>
          <dd
            className={cn(
              "whitespace-pre-line",
              allergies.tone === "ok" ? "font-medium" : "font-bold",
            )}
          >
            {allergies.text}
          </dd>
          {allergies.detail && <dd className="text-xs">{allergies.detail}</dd>}
          {patientId && (
            <dd>
              <AskAllergies patientId={patientId} allergies={summary} />
            </dd>
          )}
        </div>
        <div className="px-2 py-1">
          <dt className="text-xs font-medium text-muted-foreground">
            Medicación actual
          </dt>
          <dd className={cn("whitespace-pre-line text-foreground", clamp)}>
            {medication || "Sin medicación registrada"}
          </dd>
        </div>
        <div className="px-2 py-1">
          <dt className="text-xs font-medium text-muted-foreground">
            Antecedentes
          </dt>
          <dd className={cn("text-foreground", clamp)}>
            {antecedentes || "Sin antecedentes registrados"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
