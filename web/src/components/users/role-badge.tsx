import { Badge } from "@/components/ui/badge";
import { DOCTOR_COLOR_CLASSES, ROLE_LABELS } from "@/lib/roles";
import type { Role } from "@/lib/types";

// Quien administra, en azul; quien pasa consulta, con el color de los médicos
// (el mismo de sus iniciales); el resto, neutro.
export function RoleBadge({ role }: { role: Role }) {
  return (
    <Badge
      className={role === "profesional" ? DOCTOR_COLOR_CLASSES : undefined}
      tone={role === "admin" || role === "superadmin" ? "info" : "neutral"}
    >
      {ROLE_LABELS[role] ?? role}
    </Badge>
  );
}
