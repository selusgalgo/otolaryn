import { apiFetch } from "@/lib/api";
import type { InsuranceOption } from "@/lib/insurance-options";
import type { InsuranceEntity } from "@/lib/types";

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
