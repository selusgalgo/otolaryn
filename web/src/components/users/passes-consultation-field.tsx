"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

// «Pasa consulta»: la función clínica, aparte del rol de acceso. Se guarda en
// staff_function = 'profesional' (lo que antes era la «Función adicional:
// Doctor» del administrador):
//   - Profesional: siempre activa (no se puede quitar);
//   - Administrador: opcional; con ella tiene agenda y horario propios,
//     aparece como profesional y conserva sus permisos de administrador;
//   - Recepción: nunca disponible.
// El valor viaja en un campo oculto `staffFunction`. Si un administrador tenía
// la función antigua «Recepción», se conserva mientras no se active «Pasa
// consulta».
export function PassesConsultationField({
  id,
  role,
  staffFunction,
  initialStaffFunction,
  onChange,
  disabled,
}: {
  id: string;
  role: string;
  staffFunction: string;
  initialStaffFunction?: string | null;
  onChange: (staffFunction: string) => void;
  disabled?: boolean;
}) {
  const isAdmin = role === "admin";
  const checked =
    role === "profesional" || (isAdmin && staffFunction === "profesional");
  const fallback =
    initialStaffFunction && initialStaffFunction !== "profesional"
      ? initialStaffFunction
      : "";
  const hint =
    role === "profesional"
      ? "Siempre activa para el rol Profesional."
      : role === "recepcion"
        ? "No disponible para Recepción."
        : "Con ella tiene agenda y horario propios, se le pueden dar citas y puede ser responsable de consultas. Conserva sus permisos de administrador.";

  return (
    <div className="space-y-1">
      <input
        type="hidden"
        name="staffFunction"
        value={isAdmin ? staffFunction : ""}
      />
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled || !isAdmin}
          onCheckedChange={(value) =>
            onChange(value === true ? "profesional" : fallback)
          }
          aria-describedby={`${id}-hint`}
        />
        <Label htmlFor={id} className="font-normal">
          Pasa consulta
        </Label>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}
