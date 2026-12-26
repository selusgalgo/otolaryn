import { ClinicShell } from "@/components/layout/clinic-shell";
import { LeaveSetupButton } from "@/components/setup/leave-setup-button";

// El asistente de configuración va a pantalla completa, sin la barra lateral:
// una sola cosa a la vez, y se sale con «Seguir más tarde».
export default function SetupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClinicShell>
      {(_me, banner) => (
        <>
          <header className="bg-nav">
            <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG, next/image adds no value here */}
              <img
                src="/logo-on-dark.svg"
                alt="Mederi"
                className="h-9 w-auto"
              />
              <LeaveSetupButton />
            </div>
          </header>
          <main className="mx-auto max-w-4xl px-4 py-6">
            {banner}
            {children}
          </main>
        </>
      )}
    </ClinicShell>
  );
}
