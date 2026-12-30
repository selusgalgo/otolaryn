import { AppFrame } from "@/components/layout/app-frame";
import { Container } from "@/components/layout/container";
import { PlatformSidebar } from "@/components/layout/platform-sidebar";
import { SessionGuard } from "@/components/layout/session-guard";
import type { Me } from "@/lib/types";

// El marco de la plataforma (superadmin): lo usan sus páginas y «Mi cuenta».
export function PlatformShell({
  me,
  children,
}: {
  me: Me;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-surface">
      <PlatformSidebar me={me} />
      <AppFrame />
      <main className="pb-16 md:py-2 md:pr-2 md:pl-60">
        <Container size="default" className="py-6">
          {children}
        </Container>
      </main>
      <SessionGuard />
    </div>
  );
}
