import { apiFetch } from "@/lib/api";
import type { InsuranceOption } from "@/lib/insurance-options";
import type { InsuranceEntity, Patient } from "@/lib/types";

// Solo servidor (usa la sesión). Los componentes de cliente toman el tipo y
// choosableInsuranceOptions de lib/insurance-options.
export type { InsuranceOption };

// Read access is open to every tenant role (admin/profesional/recepcion),
// unlike getPractitionerOptions — there's no "own agenda" equivalent
// restriction for a plain catalog lookup like this one.
export async function getInsuranceOptions(): Promise<InsuranceOption[]> {
  const entities = await apiFetch<InsuranceEntity[]>("/insurance-entities");
  return entities
    .map((e) => ({ id: e.id, label: e.name, active: e.active !== false }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));
}

// Pone a cada paciente el nombre de su aseguradora (también si está
// desactivada), que la API da solo por id. Si el catálogo falla, o no trae la
// suya, insuranceName queda sin definir: no se dice «Sin aseguradora» de quien
// sí la tiene, y la búsqueda funciona igual.
export async function withInsuranceNames<
  P extends Pick<Patient, "insuranceEntityId">,
>(
  patients: P[] | Promise<P[]>,
): Promise<(P & Pick<Patient, "insuranceName">)[]> {
  const [found, options] = await Promise.all([
    patients,
    getInsuranceOptions().catch((): InsuranceOption[] => []),
  ]);
  const names = new Map(options.map((option) => [option.id, option.label]));
  return found.map((patient) => ({
    ...patient,
    insuranceName: patient.insuranceEntityId
      ? names.get(patient.insuranceEntityId)
      : null,
  }));
}
