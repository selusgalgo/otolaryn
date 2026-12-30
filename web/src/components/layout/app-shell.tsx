import { AppFrame } from "@/components/layout/app-frame";
import { ClinicShell } from "@/components/layout/clinic-shell";
import { Container } from "@/components/layout/container";
import { Sidebar } from "@/components/layout/sidebar";

// El marco de la clínica: menú, hoja clara y contenido. Lo usan todas las
// páginas de (app) y «Mi cuenta», que no está en ese grupo porque también la
// abre el superadmin.
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ClinicShell>
      {(me, banner) => (
        <>
          <Sidebar me={me} />
          <AppFrame />
          <main className="pb-16 md:py-2 md:pr-2 md:pl-60">
            <Container className="py-6">
              {banner}
              {children}
            </Container>
          </main>
        </>
      )}
    </ClinicShell>
  );
}
