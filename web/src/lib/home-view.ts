import type { Me } from "@/lib/types";

// Qué enseña Inicio: a quien pasa consulta, su paciente siguiente y su lista;
// en recepción, el buscador y la sala de espera; a quien administra, cómo va
// la clínica. Solo decide qué se enseña: los permisos los comprueba la API.
export type HomeView = "doctor" | "desk" | "clinic";

export const HOME_VIEW_LABELS: Record<HomeView, string> = {
  doctor: "Mis pacientes",
  desk: "Recepción",
  clinic: "Toda la clínica",
};

// Las que puede ver, la suya primero. Un administrador que además pasa
// consulta o está en recepción tiene dos y elige con un botón.
export function homeViews(
  me: Pick<Me, "role" | "staffFunction">,
): [HomeView, ...HomeView[]] {
  if (me.role === "profesional") return ["doctor"];
  if (me.role === "recepcion") return ["desk"];
  if (me.staffFunction === "profesional") return ["doctor", "clinic"];
  if (me.staffFunction === "recepcion") return ["desk", "clinic"];
  return ["clinic"];
}

// La pedida en la dirección, si le corresponde; si no, la suya.
export function resolveHomeView(
  views: [HomeView, ...HomeView[]],
  requested?: string,
): HomeView {
  return views.find((view) => view === requested) ?? views[0];
}
