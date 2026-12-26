import { apiFetch } from "@/lib/api";
import {
  buildPatientClinicalSummary,
  type PatientClinicalSummary,
} from "@/lib/patient-clinical-summary";
import type { AntecedenteType, Patient, PatientAntecedente } from "@/lib/types";

// Datos de la cabecera de la consulta, para las páginas del servidor (nueva
// consulta y página de una consulta). Solo administradores y profesionales:
// los antecedentes son contenido clínico y la API responde 403 a Recepción.
export async function getPatientClinicalSummary(
  patient: Patient,
): Promise<PatientClinicalSummary> {
  const [types, marked] = await Promise.all([
    apiFetch<AntecedenteType[]>("/antecedente-types"),
    apiFetch<PatientAntecedente[]>(
      `/patients/${encodeURIComponent(patient.id)}/antecedentes`,
    ),
  ]);
  return buildPatientClinicalSummary(patient, types, marked);
}
