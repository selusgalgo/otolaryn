import Link from "next/link";
import {
  ArrowLeftIcon,
  ArrowLeftOnRectangleIcon,
} from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileForm } from "@/components/account/profile-form";
import { PasswordForm } from "@/components/account/password-form";
import { logoutAction } from "@/lib/actions/auth";
import { apiFetch } from "@/lib/api";
import { getCurrentUser, homeForRole } from "@/lib/auth";
import type { AccountProfile } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";
import { Container } from "@/components/layout/container";

// Deliberately outside both (app) and (platform) — every role, including
// superadmin (who has no tenant and never enters (app)), lands here the
// same way, so this page can't depend on either group's chrome/layout.
export default async function AccountPage() {
  const [me, profile] = await Promise.all([
    getCurrentUser(),
    apiFetch<AccountProfile>("/account"),
  ]);

  return (
    <div className="min-h-screen bg-surface">
      <header className="flex items-center justify-between bg-nav px-4 py-3">
        <Link
          href={homeForRole(me.role)}
          className="flex items-center gap-2 text-sm font-medium text-nav-foreground/70 hover:text-nav-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          Volver
        </Link>
        <form action={logoutAction}>
          <button
            type="submit"
            aria-label="Cerrar sesión"
            className="rounded-lg p-2 text-nav-foreground/70 hover:bg-white/10 hover:text-nav-foreground"
          >
            <ArrowLeftOnRectangleIcon className="size-5" />
          </button>
        </form>
      </header>

      <Container asChild size="narrow" className="space-y-4 py-6">
        <main>
          <PageHeader title="Mi cuenta" />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Datos personales</CardTitle>
            </CardHeader>
            <CardContent>
              <ProfileForm profile={profile} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cambiar contraseña</CardTitle>
            </CardHeader>
            <CardContent>
              <PasswordForm />
            </CardContent>
          </Card>
        </main>
      </Container>
    </div>
  );
}
