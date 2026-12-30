import { AppShell } from "@/components/layout/app-shell";
import { PlatformShell } from "@/components/layout/platform-shell";
import { getCurrentUser } from "@/lib/auth";

// «Mi cuenta» es la misma página para todos, pero cada uno la ve dentro de su
// marco: el de la clínica o, el superadmin, el de la plataforma. Antes iba
// suelta, con una barra propia y «Volver», como si se hubiera salido de la
// aplicación.
export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await getCurrentUser();
  return me.role === "superadmin" ? (
    <PlatformShell me={me}>{children}</PlatformShell>
  ) : (
    <AppShell>{children}</AppShell>
  );
}
