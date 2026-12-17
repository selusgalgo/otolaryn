import { redirect } from "next/navigation";
import { DraftScopeProvider } from "@/components/layout/draft-scope";
import { HotjarSuppress } from "@/components/layout/hotjar-suppress";
import { MaintenanceBanner } from "@/components/maintenance/maintenance-banner";
import { MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { SessionGuard } from "@/components/layout/session-guard";
import { Sidebar } from "@/components/layout/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { UnsavedChangesDialog } from "@/components/layout/unsaved-changes-dialog";
import { getCurrentUser } from "@/lib/auth";
import { decodeJwtClaims } from "@/lib/jwt";
import { getMaintenanceNotice } from "@/lib/maintenance-server";
import { getSessionToken } from "@/lib/session";
import { Container } from "@/components/layout/container";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // En paralelo: el aviso no depende del usuario y así no alarga la carga.
  const [me, maintenance] = await Promise.all([
    getCurrentUser(),
    getMaintenanceNotice(),
  ]);

  // superadmin has no tenant and none of these routes apply to it — the
  // backend would 403 every one of them anyway (RolesGuard), this just
  // avoids ever rendering the clinic chrome for that role.
  if (me.role === "superadmin") {
    redirect("/platform");
  }

  // Mantenimiento completo de la clínica: no se pinta nada de la app (la API
  // rechazaría cada consulta con 503), solo el aviso. El banner, invisible
  // aquí, sigue consultando el estado y refresca al reabrirse.
  if (maintenance?.mode === "maintenance") {
    return (
      <>
        <MaintenanceScreen notice={maintenance} />
        <MaintenanceBanner initialNotice={maintenance} />
        <SessionGuard />
      </>
    );
  }

  // Identifica clínica + usuario para las claves de los borradores locales.
  // Se lee sin verificar la firma del JWT: getCurrentUser ya validó la
  // sesión contra la API y esto solo separa borradores de personas distintas.
  const claims = decodeJwtClaims(await getSessionToken());
  const draftScope = claims?.sub
    ? `${claims.tenant_id ?? "none"}:${claims.sub}`
    : null;

  return (
    <DraftScopeProvider scope={draftScope}>
      {/* Hotjar: todo el texto de la zona autenticada se enmascara (datos de
          pacientes). El div cubre el primer pintado; HotjarSuppress cubre
          además los portales (diálogos, desplegables) fuera de este árbol. */}
      <div className="min-h-screen bg-surface" data-hj-suppress="">
        <HotjarSuppress />
        <Sidebar me={me} />
        <main className="pb-16 md:pb-0 md:pl-60">
          <Container className="py-6">
            <MaintenanceBanner initialNotice={maintenance} />
            {children}
          </Container>
        </main>
        <SessionGuard />
        <Toaster position="top-center" />
        <UnsavedChangesDialog />
      </div>
    </DraftScopeProvider>
  );
}
