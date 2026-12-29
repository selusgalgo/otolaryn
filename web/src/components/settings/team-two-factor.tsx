import Link from "next/link";
import { RoleBadge } from "@/components/users/role-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { userDisplayName } from "@/lib/doctor-name";
import type { AppUser } from "@/lib/types";

// Quién de la clínica entra con código y quién solo con la contraseña. Los
// desactivados no cuentan: no pueden entrar.
export function TeamTwoFactor({
  users,
  meId,
}: {
  users: AppUser[];
  meId?: string;
}) {
  // Primero quien falta, que es lo que se viene a mirar.
  const team = users
    .filter((user) => user.active)
    .sort(
      (a, b) =>
        Number(a.twoFactorEnabled ?? false) -
        Number(b.twoFactorEnabled ?? false),
    );
  const enabled = team.filter((user) => user.twoFactorEnabled).length;

  return (
    <div className="space-y-4 text-sm">
      <p className="font-medium">
        {enabled === team.length
          ? "Todo el equipo la tiene activada."
          : enabled === 0
            ? "Todavía no la tiene activada nadie."
            : `La ${enabled === 1 ? "tiene" : "tienen"} activada ${enabled} de ${team.length} personas.`}
      </p>
      <p className="text-muted-foreground">
        Cada persona la activa con su móvil en «Mi cuenta». Si alguien pierde el
        móvil y sus códigos de recuperación, restablécesela en Usuarios.
      </p>
      <ul className="divide-y border-y">
        {team.map((user) => (
          <li
            key={user.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium">{userDisplayName(user)}</span>
              {user.id === meId && (
                <span className="text-muted-foreground">(tú)</span>
              )}
              <RoleBadge role={user.role} />
            </span>
            <Badge tone={user.twoFactorEnabled ? "success" : "warning"}>
              {user.twoFactorEnabled ? "Activada" : "Sin activar"}
            </Badge>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/users">Ir a Usuarios</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/users/access-log">Ver los cambios</Link>
        </Button>
      </div>
    </div>
  );
}
