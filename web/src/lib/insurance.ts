import { apiFetch } from "@/lib/api";
import type { InsuranceEntity } from "@/lib/types";

export interface InsuranceOption {
  id: string;
  label: string;
  // Desactivada en Configuración: no se ofrece, salvo en la ficha que ya la
  // tiene (ver choosableInsuranceOptions).
  active: boolean;
}

// Lo que se puede elegir en un selector de aseguradora: las activas y, si la
// ficha ya tiene una desactivada, también esa, para no perderla al guardar.
export function choosableInsuranceOptions(
  options: InsuranceOption[] | null | undefined,
  currentId?: string | null,
): InsuranceOption[] {
  return (options ?? []).filter(
    (option) => option.active || option.id === currentId,
  );
}

// Read access is open to every tenant role (admin/profesional/recepcion),
// unlike getPractitionerOptions — there's no "own agenda" equivalent
// restriction for a plain catalog lookup like this one.
export async function getInsuranceOptions(): Promise<InsuranceOption[]> {
  const entities = await apiFetch<InsuranceEntity[]>("/insurance-entities");
  return entities
    .map((e) => ({ id: e.id, label: e.name, active: e.active !== false }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));
}
