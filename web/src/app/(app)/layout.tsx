import { ClinicShell } from "@/components/layout/clinic-shell";
import { Container } from "@/components/layout/container";
import { AppFrame } from "@/components/layout/app-frame";
import { Sidebar } from "@/components/layout/sidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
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
