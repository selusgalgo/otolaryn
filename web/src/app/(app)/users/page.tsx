import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { CreateUserDialog } from "@/components/users/create-user-dialog";
import { RoleBadge } from "@/components/users/role-badge";
import { UserRowActions } from "@/components/users/user-row-actions";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import { isDoctor, userDisplayName } from "@/lib/doctor-name";
import { apiFetch } from "@/lib/api";
import {
  deleteUserAction,
  resetUserTwoFactorAction,
  setUserActiveAction,
  updateUserAction,
  resetUserPasswordAction,
} from "@/lib/actions/users";
import { getCurrentUser } from "@/lib/auth";
import { getSessionToken } from "@/lib/session";
import { decodeJwtClaims } from "@/lib/jwt";
import { practicesMedicine, STAFF_FUNCTION_LABELS } from "@/lib/roles";
import type { AppUser } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";

function UserRole({ user }: { user: AppUser }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <RoleBadge role={user.role} />
      {user.role === "admin" && user.staffFunction === "profesional" && (
        <span className="text-detail text-muted-foreground">
          · Pasa consulta
        </span>
      )}
      {user.role === "admin" && user.staffFunction === "recepcion" && (
        <span className="text-detail text-muted-foreground">
          · también {STAFF_FUNCTION_LABELS.recepcion}
        </span>
      )}
    </div>
  );
}

export default async function UsersPage() {
  const me = await getCurrentUser();
  // Not in the sidebar for anyone else, but guard the route itself too —
  // the backend would 403 the GET below anyway, this just avoids a broken
  // page if a non-admin lands here directly.
  if (me.role !== "admin") {
    redirect("/dashboard");
  }

  const users = await apiFetch<AppUser[]>("/users");
  // Para no ofrecer en la propia fila acciones que la API rechaza siempre
  // (desactivarse, eliminarse o quitarse el rol de administrador).
  const meId = decodeJwtClaims(await getSessionToken())?.sub;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Usuarios"
        actions={
          <div className="flex flex-wrap gap-2">
            {/* Quién ha abierto fichas, consultas y PDF (solo administración). */}
            <Button asChild variant="outline">
              <Link href="/users/access-log">Registro de accesos</Link>
            </Button>
            <CreateUserDialog />
          </div>
        }
      />

      <div className="rounded-md border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead className="hidden md:table-cell">Email</TableHead>
              <TableHead className="hidden md:table-cell">Rol</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="text-center text-muted-foreground"
                >
                  No hay usuarios todavía.
                </TableCell>
              </TableRow>
            )}
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="whitespace-normal">
                  <div className="flex items-center gap-3">
                    <InitialsAvatar
                      firstName={user.firstName}
                      lastName={user.lastName}
                      size="sm"
                      variant={isDoctor(user) ? "doctor" : "patient"}
                    />
                    <div className="min-w-0 space-y-1">
                      <span
                        className={
                          !user.active
                            ? "text-muted-foreground line-through"
                            : undefined
                        }
                      >
                        {userDisplayName(user)}
                      </span>
                      {!user.active && (
                        <Badge className="ml-2">Desactivado</Badge>
                      )}
                      {user.active && (
                        <p className="text-detail text-muted-foreground">
                          {user.twoFactorEnabled
                            ? "Verificación en dos pasos activada"
                            : "Sin verificación en dos pasos"}
                        </p>
                      )}
                      {/* En el móvil no caben las columnas: van debajo. */}
                      <div className="space-y-1 md:hidden">
                        <p className="text-detail break-all text-muted-foreground">
                          {user.email}
                        </p>
                        <UserRole user={user} />
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {user.email}
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <UserRole user={user} />
                </TableCell>
                <TableCell className="text-right">
                  <UserRowActions
                    user={user}
                    isSelf={user.id === meId}
                    scheduleHref={
                      user.active &&
                      practicesMedicine(user.role, user.staffFunction)
                        ? `/users/${user.id}/schedule`
                        : undefined
                    }
                    updateAction={updateUserAction.bind(null, user.id)}
                    resetPasswordAction={resetUserPasswordAction.bind(
                      null,
                      user.id,
                    )}
                    resetTwoFactorAction={resetUserTwoFactorAction.bind(
                      null,
                      user.id,
                    )}
                    deleteAction={deleteUserAction.bind(null, user.id)}
                    setActiveAction={setUserActiveAction.bind(null, user.id)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
