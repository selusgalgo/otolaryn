import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  AntecedentesSection,
  AppointmentsSection,
  ClinicProfileSection,
  ConsentsSection,
  InsuranceSection,
  ScheduleSection,
  SecuritySection,
  SetupSection,
  WhatsappSection,
} from "./sections";

// Una sección de Configuración cada vez, elegida en el menú de layout.tsx.
export default async function SettingsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  // Checked here too, not only in layout.tsx: layout and page render in
  // parallel, so the page must not start fetching for a non-admin.
  const me = await getCurrentUser();
  if (me.role !== "admin") redirect("/dashboard");

  switch ((await params).section) {
    case "setup":
      return <SetupSection me={me} />;
    case "clinic-profile":
      return <ClinicProfileSection />;
    case "schedule":
      return <ScheduleSection me={me} />;
    case "appointments":
      return <AppointmentsSection />;
    case "whatsapp-booking":
      return <WhatsappSection />;
    case "antecedentes":
      return <AntecedentesSection />;
    case "insurance":
      return <InsuranceSection />;
    case "consents":
      return <ConsentsSection />;
    case "security":
      return <SecuritySection />;
    default:
      redirect("/settings");
  }
}
