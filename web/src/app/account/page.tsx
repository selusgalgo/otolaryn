import { ClockIcon, KeyIcon, UserIcon } from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileForm } from "@/components/account/profile-form";
import { PasswordForm } from "@/components/account/password-form";
import { TwoFactorCard } from "@/components/account/two-factor-card";
import { MySchedule } from "@/components/account/my-schedule";
import { apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { clinicDateInputValue } from "@/lib/clinic-time";
import { practicesMedicine } from "@/lib/roles";
import type { AccountProfile, Roster, TwoFactorStatus } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";

// Deliberately outside both (app) and (platform) — every role, including
// superadmin (who has no tenant and never enters (app)), lands here the
// same way; its own layout puts it inside the frame that role uses.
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
    <div className="space-y-4">
      <PageHeader title="Mi cuenta" />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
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
        </div>
        <div className="min-w-0 space-y-4">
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
          <TwoFactorCard status={twoFactor} />
        </div>
      </div>
    </div>
  );
}
