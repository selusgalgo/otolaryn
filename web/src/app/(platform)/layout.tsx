import { redirect } from "next/navigation";
import { PlatformShell } from "@/components/layout/platform-shell";
import { getCurrentUser } from "@/lib/auth";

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

  return <PlatformShell me={me}>{children}</PlatformShell>;
}
