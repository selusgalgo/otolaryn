"use server";

import { revalidatePath } from "next/cache";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  MaintenanceMode,
  MaintenanceNotice,
  MaintenanceState,
} from "@/lib/maintenance";

// Lo usa el aviso de la zona de clínica para enterarse de los cambios sin
// recargar la página.
export async function getMaintenanceNoticeAction(): Promise<{
  notice: MaintenanceNotice | null;
} | null> {
  try {
    return await apiFetch<{ notice: MaintenanceNotice | null }>(
      "/maintenance/status",
    );
  } catch {
    // Sin respuesta se mantiene lo último conocido.
    return null;
  }
}

export interface UpdateMaintenanceInput {
  revision: number;
  mode: MaintenanceMode;
  title: string;
  message: string;
  reason: string;
  tenantIds: string[];
  nextUpdateAt: string | null;
}

export async function updateMaintenanceAction(
  input: UpdateMaintenanceInput,
): Promise<{ error?: string; state?: MaintenanceState }> {
  const normal = input.mode === "normal";
  try {
    const state = await apiFetch<MaintenanceState>("/platform/maintenance", {
      method: "PUT",
      body: {
        revision: input.revision,
        mode: input.mode,
        reason: input.reason,
        ...(normal
          ? {}
          : {
              title: input.title,
              message: input.message,
              tenantIds: input.tenantIds,
              nextUpdateAt: input.nextUpdateAt,
            }),
      },
    });
    revalidatePath("/platform/maintenance");
    return { state };
  } catch (error) {
    return {
      error:
        error instanceof ApiError
          ? error.message
          : "No se pudo cambiar el estado del servicio.",
    };
  }
}
