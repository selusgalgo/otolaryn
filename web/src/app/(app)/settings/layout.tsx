import { redirect } from "next/navigation";
import { SettingsNav } from "@/components/settings/settings-nav";
import { getCurrentUser } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { SettingsTitle } from "@/components/settings/settings-title";

// Shared shell for every Configuración section: the section menu stays on
// screen on desktop (left column) while only the right side changes. On
// mobile the menu is the cover page and each section links back to it.
export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await getCurrentUser();
  // Not in the sidebar for anyone else, but guard the routes themselves
  // too — each section 403s at the backend anyway for a non-admin, this
  // just avoids landing on a broken page first.
  if (me.role !== "admin") {
    redirect("/dashboard");
  }
  const whatsapp = await apiFetch<{ platformEnabled: boolean }>(
    "/settings/whatsapp-booking",
  );

  return (
    <div className="space-y-4 lg:space-y-6">
      <SettingsTitle />
      <div className="grid items-start gap-4 lg:grid-cols-12 lg:gap-6">
        <SettingsNav whatsappEnabled={whatsapp.platformEnabled} />
        <div className="min-w-0 space-y-4 lg:col-span-8 xl:col-span-9">
          {children}
        </div>
      </div>
    </div>
  );
}
