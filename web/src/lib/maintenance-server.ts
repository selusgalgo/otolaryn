import { cache } from "react";
import { apiFetch } from "@/lib/api";
import type { MaintenanceNotice } from "@/lib/maintenance";

// Aviso de la clínica del usuario actual. Si la consulta falla se sigue sin
// aviso: el bloqueo real lo hace la API en cada petición, esto solo informa.
export const getMaintenanceNotice = cache(
  async (): Promise<MaintenanceNotice | null> => {
    try {
      const { notice } = await apiFetch<{ notice: MaintenanceNotice | null }>(
        "/maintenance/status",
      );
      return notice;
    } catch {
      return null;
    }
  },
);
