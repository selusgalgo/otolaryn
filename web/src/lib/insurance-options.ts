// Lo que usan los selectores de aseguradora en el navegador. Va aparte de
// lib/insurance.ts porque aquel llama a la API con la sesión (next/headers)
// y un componente de cliente no puede importarlo (ver client-boundary.test).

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
