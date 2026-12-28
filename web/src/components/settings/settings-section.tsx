import { ScrollToAnchor } from "./scroll-to-anchor";
import { SETTINGS_SECTIONS } from "./settings-sections";

// La sección abierta de Configuración, con el título y la descripción de la
// misma lista que el menú.
export function SettingsSection({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  const section = SETTINGS_SECTIONS.find((s) => s.id === id);
  if (!section) return null;

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4">
      <div className="space-y-1">
        <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
          {section.title}
        </h2>
        <p className="text-sm text-muted-foreground">{section.description}</p>
      </div>
      {children}
      <ScrollToAnchor />
    </section>
  );
}
