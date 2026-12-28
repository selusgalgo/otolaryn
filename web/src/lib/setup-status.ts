import type { SetupItem, SetupMilestone } from "@/lib/types";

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
  return requiredSetupItems(milestones).filter((item) => !item.done).length;
}

export interface SetupProgress {
  done: number;
  total: number;
  percent: number;
  // El primero que falta, en el orden en que se enseñan; null: está todo.
  next: SetupItem | null;
}

// Lo obligatorio de la puesta en marcha: lo que cuenta para el porcentaje. Lo
// recomendado y los hitos opcionales (WhatsApp) no: una clínica sin página web
// no llegaría nunca al 100 %.
export function requiredSetupItems(milestones: SetupMilestone[]): SetupItem[] {
  return milestones
    .filter((milestone) => !milestone.optional)
    .flatMap((milestone) => milestone.items)
    .filter((item) => item.required);
}

export function setupProgress(milestones: SetupMilestone[]): SetupProgress {
  const items = requiredSetupItems(milestones);
  const done = items.filter((item) => item.done).length;
  return {
    done,
    total: items.length,
    percent: items.length > 0 ? Math.round((done / items.length) * 100) : 100,
    next: items.find((item) => !item.done) ?? null,
  };
}

// Lo que dice el botón de cada paso.
const SETUP_ACTIONS: Record<string, string> = {
  "clinic-hours": "Revisar el horario",
  practitioner: "Elegir quién pasa consulta",
  "appointment-type": "Crear un tipo de cita",
  pdf: "Completar los datos",
  "privacy-notice": "Escribir la cláusula",
  antecedentes: "Revisar antecedentes",
  insurers: "Revisar aseguradoras",
};

export function setupActionLabel(item: SetupItem): string {
  return SETUP_ACTIONS[item.key] ?? "Completar este paso";
}
