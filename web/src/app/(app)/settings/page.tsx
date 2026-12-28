import Link from "next/link";
import { redirect } from "next/navigation";
import { SettingsSection } from "@/components/settings/settings-section";
import { SetupMilestones } from "@/components/settings/setup-milestones";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { canStartPracticing } from "@/lib/roles";
import type { SetupState } from "@/lib/types";

// La portada de Configuración: qué falta por configurar. El resto de
// secciones, en [section].
export default async function SettingsPage() {
  // Checked here too, not only in layout.tsx: layout and page render in
  // parallel, so the page must not start fetching for a non-admin.
  const me = await getCurrentUser();
  if (me.role !== "admin") redirect("/dashboard");

  const setup = await apiFetch<SetupState>("/settings/setup-status");

  return (
    <SettingsSection id="setup">
      <Button asChild variant="outline">
        <Link href="/setup">Abrir la configuración guiada</Link>
      </Button>
      <SetupMilestones
        state={setup}
        canStartPracticing={canStartPracticing(me.role, me.staffFunction)}
      />
    </SettingsSection>
  );
}
