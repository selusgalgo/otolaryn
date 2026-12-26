import { formatInClinicTimeZone } from "@/lib/clinic-time";
import type {
  AntecedenteType,
  DrugAllergiesStatus,
  Patient,
  PatientAntecedente,
} from "@/lib/types";

// Lo que la cabecera de la consulta (PatientClinicalHeader) enseña del
// paciente mientras se escribe: quién es, su edad, sus alergias, su medicación
// y sus antecedentes. Solo datos, para poder pasarlo de una página del
// servidor a un componente de cliente.
export interface PatientClinicalSummary {
  name: string;
  dateOfBirth: string | null;
  drugAllergies: string | null;
  drugAllergiesStatus: DrugAllergiesStatus;
  drugAllergiesReviewedAt: string | null;
  currentMedications: string | null;
  personalAntecedentes: string[];
  familyAntecedentes: string[];
}

function antecedenteLabels(
  types: AntecedenteType[],
  marked: PatientAntecedente[],
  category: AntecedenteType["category"],
): string[] {
  const detalleByType = new Map(
    marked.map((m) => [m.antecedenteTypeId, m.detalle?.trim() || null]),
  );
  return types
    .filter((t) => t.category === category && detalleByType.has(t.id))
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((t) => {
      const detalle = detalleByType.get(t.id);
      return detalle ? `${t.name} (${detalle})` : t.name;
    });
}

export function buildPatientClinicalSummary(
  patient: Patient,
  types: AntecedenteType[],
  marked: PatientAntecedente[],
): PatientClinicalSummary {
  return {
    name: `${patient.firstName} ${patient.lastName}`.trim(),
    dateOfBirth: patient.dateOfBirth,
    drugAllergies: patient.drugAllergies,
    drugAllergiesStatus: patient.drugAllergiesStatus,
    drugAllergiesReviewedAt: patient.drugAllergiesReviewedAt,
    currentMedications: patient.currentMedications,
    personalAntecedentes: antecedenteLabels(types, marked, "personal"),
    familyAntecedentes: antecedenteLabels(types, marked, "familiar"),
  };
}

// Cómo se lee el estado de las alergias, igual en la ficha y en la cabecera
// de la consulta:
//   - «registradas»: el texto, resaltado en rojo;
//   - «Sin alergias conocidas», con la fecha en que se comprobó;
//   - «Sin preguntar»: falta el dato (resaltado para que se pregunte).
export interface AllergiesDisplay {
  tone: "alert" | "ok" | "unknown";
  text: string;
  detail: string | null;
}

export function allergiesDisplay(
  patient: Pick<
    PatientClinicalSummary,
    "drugAllergies" | "drugAllergiesStatus" | "drugAllergiesReviewedAt"
  >,
): AllergiesDisplay {
  const text = patient.drugAllergies?.trim();
  if (text) return { tone: "alert", text, detail: null };
  if (patient.drugAllergiesStatus === "sin_alergias") {
    return {
      tone: "ok",
      text: "Sin alergias conocidas",
      detail: patient.drugAllergiesReviewedAt
        ? `Comprobado el ${formatInClinicTimeZone(
            patient.drugAllergiesReviewedAt,
            { day: "2-digit", month: "2-digit", year: "numeric" },
          )}`
        : null,
    };
  }
  return {
    tone: "unknown",
    text: "Sin preguntar",
    detail: "No consta si tiene alergias.",
  };
}
