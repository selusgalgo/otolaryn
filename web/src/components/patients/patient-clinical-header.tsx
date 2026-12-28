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

// En el móvil cada dato va en una línea (etiqueta y valor seguidos): la
// cabecera está fija y en columnas ocupaba un cuarto de la pantalla.
const ROW = "flex gap-2 px-2 sm:block sm:py-1";
const ROW_LABEL =
  "shrink-0 text-xs leading-5 font-medium text-muted-foreground sm:leading-4";

export const ALLERGY_TONE = {
  alert: "border-destructive-line bg-destructive-soft text-destructive",
  unknown: "border-warning-line bg-warning-soft text-warning",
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
        "rounded-lg border bg-card p-2 text-sm shadow-sm sm:p-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2 sm:px-0">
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
      <dl
        id={detailsId}
        className="mt-1 grid grid-cols-1 gap-1 sm:mt-2 sm:grid-cols-3 sm:gap-2"
      >
        <div
          className={cn(
            "flex flex-wrap gap-x-2 rounded-md border px-2 py-1 outline-none sm:block focus-visible:ring-3 focus-visible:ring-ring/50",
            ALLERGY_TONE[allergies.tone],
          )}
          tabIndex={-1}
          data-allergies-box
          data-testid="header-allergies"
          data-tone={allergies.tone}
        >
          <dt className="text-xs leading-5 font-medium sm:leading-4">
            Alergias
          </dt>
          <dd
            className={cn(
              "whitespace-pre-line",
              allergies.tone === "ok" ? "font-medium" : "font-bold",
            )}
          >
            {allergies.text}
          </dd>
          {allergies.detail && (
            <dd className="text-xs leading-5 sm:leading-4">
              {allergies.detail}
            </dd>
          )}
          {patientId && (
            <dd className="basis-full empty:hidden">
              <AskAllergies patientId={patientId} allergies={summary} />
            </dd>
          )}
        </div>
        <div className={ROW}>
          <dt className={ROW_LABEL}>Medicación actual</dt>
          <dd
            className={cn("min-w-0 whitespace-pre-line text-foreground", clamp)}
          >
            {medication || "Sin medicación registrada"}
          </dd>
        </div>
        <div className={ROW}>
          <dt className={ROW_LABEL}>Antecedentes</dt>
          <dd className={cn("min-w-0 text-foreground", clamp)}>
            {antecedentes || "Sin antecedentes registrados"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
