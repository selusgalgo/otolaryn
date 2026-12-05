import type { Metadata } from "next";
import { Container } from "@/components/layout/container";

// Public, account-less pages (the SEPA signing link). Their own plain chrome:
// no sidebar, no session guard — the visitor is a clinic owner who has never
// logged in. Kept out of search engines: the URL is a private credential.
export const metadata: Metadata = {
  title: "Orden de domiciliación SEPA · Mederi",
  robots: { index: false, follow: false },
};

export default function SepaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b bg-background py-3">
        <Container size="default" className="flex items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG, next/image adds no value here */}
          <img
            src="/logo-horizontal.svg"
            alt="Mederi"
            className="h-10 w-auto"
          />
        </Container>
      </header>
      <Container asChild size="default" className="py-6">
        <main>{children}</main>
      </Container>
    </div>
  );
}
