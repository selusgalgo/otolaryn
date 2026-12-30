import Link from "next/link";
import {
  ArrowLeftIcon,
  ArrowLeftOnRectangleIcon,
  ClockIcon,
  KeyIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileForm } from "@/components/account/profile-form";
import { PasswordForm } from "@/components/account/password-form";
import { TwoFactorCard } from "@/components/account/two-factor-card";
import { MySchedule } from "@/components/account/my-schedule";
import { logoutAction } from "@/lib/actions/auth";
import { apiFetch } from "@/lib/api";
import { getCurrentUser, homeForRole } from "@/lib/auth";
import { clinicDateInputValue } from "@/lib/clinic-time";
import { practicesMedicine } from "@/lib/roles";
import type { AccountProfile, Roster, TwoFactorStatus } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";
import { Container } from "@/components/layout/container";

// Deliberately outside both (app) and (platform) — every role, including
// superadmin (who has no tenant and never enters (app)), lands here the
// same way, so this page can't depend on either group's chrome/layout.
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const [me, profile, twoFactor, { month }] = await Promise.all([
    getCurrentUser(),
    apiFetch<AccountProfile>("/account"),
    apiFetch<TwoFactorStatus>("/account/two-factor"),
    searchParams,
  ]);
  // Solo quien pasa consulta tiene horario propio (la API lo comprueba).
  const schedule = practicesMedicine(me.role, me.staffFunction)
    ? await apiFetch<Roster>(
        `/settings/my-schedule${month && MONTH.test(month) ? `?month=${month}` : ""}`,
      )
    : null;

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
              <CardTitle icon={UserIcon} accent="sand" className="text-base">
                Datos personales
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ProfileForm profile={profile} />
            </CardContent>
          </Card>

          {schedule && (
            <Card>
              <CardHeader>
                <CardTitle icon={ClockIcon} accent="sky" className="text-base">
                  Mi horario
                </CardTitle>
              </CardHeader>
              <CardContent>
                <MySchedule
                  roster={schedule}
                  todayKey={clinicDateInputValue(new Date().toISOString())}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle icon={KeyIcon} accent="blue" className="text-base">
                Cambiar contraseña
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PasswordForm />
            </CardContent>
          </Card>

          <TwoFactorCard status={twoFactor} />
        </main>
      </Container>
    </div>
  );
}
