import { redirect } from "next/navigation";
import { AppFrame } from "@/components/layout/app-frame";
import { PlatformSidebar } from "@/components/layout/platform-sidebar";
import { SessionGuard } from "@/components/layout/session-guard";
import { getCurrentUser } from "@/lib/auth";
import { Container } from "@/components/layout/container";

// Superadmin has its own navigation because it manages platform-wide clinics
// and billing rather than tenant-scoped patient and agenda pages.
export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await getCurrentUser();

  if (me.role !== "superadmin") {
    redirect("/dashboard");
  }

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
