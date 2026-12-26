import type { SetupMilestone } from "@/lib/types";

// El estado de una parte de la puesta en marcha (los pasos de WhatsApp, los
// hitos de la clínica), calculado con los datos reales.
export type SetupStatus = "pending" | "in_progress" | "done" | "attention";

export const SETUP_STATUS_LABELS: Record<SetupStatus, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  done: "Completado",
  attention: "Requiere atención",
};

// Lo que falta de la puesta en marcha, sin contar lo opcional: el número del
// contador de Inicio.
export function pendingSetupSteps(milestones: SetupMilestone[]): number {
  return milestones
    .filter((m) => !m.optional)
    .flatMap((m) => m.items)
    .filter((item) => item.required && !item.done).length;
}
