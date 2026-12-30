import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SetupSection } from "./[section]/sections";

// La portada de Configuración. En el ordenador, qué falta por configurar; en
// el móvil, solo la lista de secciones (SettingsNav), y esto tiene su propia
// página.
export default async function SettingsPage() {
  // Checked here too, not only in layout.tsx: layout and page render in
  // parallel, so the page must not start fetching for a non-admin.
  const me = await getCurrentUser();
  if (me.role !== "admin") redirect("/dashboard");

  return (
    <div className="max-lg:hidden">
      <SetupSection me={me} />
    </div>
  );
}
