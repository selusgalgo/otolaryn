import type { Patient } from "@/lib/types";
import { stripHtml } from "@/lib/utils";

type ClinicalFields = Pick<
  Patient,
  "drugAllergies" | "drugAllergiesStatus" | "currentMedications" | "notes"
>;

// La ficha está «por completar» mientras no tenga nada clínico: alergias
// sin preguntar y sin texto, sin medicación, sin resumen clínico y sin
// antecedentes. En cuanto hay algo, se completa desde cada tarjeta y la
// ficha deja de ofrecer «Completar primera ficha».
export function needsFirstRecord(
  patient: ClinicalFields,
  markedAntecedentes: readonly unknown[],
): boolean {
  return (
    patient.drugAllergiesStatus === "sin_preguntar" &&
    !patient.drugAllergies?.trim() &&
    !patient.currentMedications?.trim() &&
    !stripHtml(patient.notes ?? "") &&
    markedAntecedentes.length === 0
  );
}
