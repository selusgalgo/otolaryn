"use client";

import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { isSettingsCover } from "./settings-sections";

// «Configuración», el título de la página. En el móvil, dentro de una sección
// ya lo dice el enlace para volver: queda solo para el lector de pantalla.
export function SettingsTitle() {
  return (
    <div
      className={isSettingsCover(usePathname()) ? undefined : "max-lg:sr-only"}
    >
      <PageHeader title="Configuración" />
    </div>
  );
}
