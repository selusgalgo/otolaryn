import type { Patient } from "@/lib/types";
import { stripHtml } from "@/lib/utils";

type ClinicalFields = Pick<
  Patient,
  "drugAllergies" | "drugAllergiesStatus" | "currentMedications" | "notes"
>;

const ALL = ["alergias", "medicación", "antecedentes", "resumen clínico"];

// Lo clínico que falta en la ficha, para ofrecer «Completar primera ficha».
// Contestar solo las alergias (al firmar una consulta, por ejemplo) no la
// completa. El resumen es un texto libre: si es lo único que falta, no se
// reclama. «Sin medicación» o «sin antecedentes» no se pueden registrar aún:
// salen como que faltan.
export function firstRecordGaps(
  patient: ClinicalFields,
  markedAntecedentes: readonly unknown[],
): string[] {
  const known = [
    patient.drugAllergiesStatus !== "sin_preguntar" ||
      !!patient.drugAllergies?.trim(),
    !!patient.currentMedications?.trim(),
    markedAntecedentes.length > 0,
    !!stripHtml(patient.notes ?? ""),
  ];
  const gaps = ALL.filter((_, i) => !known[i]);
  return gaps.length === 1 && gaps[0] === ALL[3] ? [] : gaps;
}

// Nada clínico todavía: un paciente recién dado de alta.
export function isBlankRecord(gaps: string[]): boolean {
  return gaps.length === ALL.length;
}
