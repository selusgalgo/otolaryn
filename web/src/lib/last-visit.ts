import { apiFetch } from "@/lib/api";
import type { ClinicalEntry, Paginated } from "@/lib/types";

// Con unos pocos basta: por delante de la última cerrada solo puede haber
// borradores.
const RECENT = 10;

// La última consulta cerrada del paciente (firmada o anterior a la firma),
// para tenerla a la vista en la revisión. null si es la primera. Solo páginas
// del servidor de quien ve contenido clínico.
export async function getLastVisit(
  patientId: string,
): Promise<ClinicalEntry | null> {
  const { data } = await apiFetch<Paginated<ClinicalEntry>>(
    `/patients/${encodeURIComponent(patientId)}/clinical-entries?pageSize=${RECENT}`,
  );
  return data.find((entry) => entry.status !== "borrador") ?? null;
}
