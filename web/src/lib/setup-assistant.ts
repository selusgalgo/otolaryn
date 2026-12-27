import { weekSummary } from "@/lib/schedule-summary";
import type {
  ClinicProfile,
  PractitionerSchedules,
  SetupItem,
  SetupState,
} from "@/lib/types";

// Los pasos del asistente de configuración, en orden. La API guarda cuáles se
// han revisado (menos el resumen); la web decide cuáles se enseñan.
export type SetupStepKey =
  | "clinic"
  | "team"
  | "hours"
  | "professionals"
  | "appointment-types"
  | "consultation"
  | "summary";
export type ConfirmableStep = Exclude<SetupStepKey, "summary">;

export interface SetupStep {
  key: SetupStepKey;
  title: string;
  description: string;
  // Se puede saltar sin que impida dar citas.
  optional?: boolean;
}

const STEPS: SetupStep[] = [
  {
    key: "clinic",
    title: "Tu clínica",
    description:
      "El nombre, la dirección y el teléfono salen en los informes y recetas. Lo demás es opcional.",
  },
  {
    key: "team",
    title: "Quién pasa consulta",
    description:
      "Cada profesional tiene su propia agenda. Quien administra la clínica también puede pasar consulta.",
  },
  {
    key: "hours",
    title: "Horario de la clínica",
    description:
      "Las citas se dan dentro de este horario. Hemos puesto uno de ejemplo: cámbialo por el tuyo.",
  },
  {
    key: "professionals",
    title: "Horario de cada profesional",
    description:
      "Quien no tenga uno propio sigue el de la clínica. Cambia solo el de quien tenga otro.",
  },
  {
    key: "appointment-types",
    title: "Tipos de cita",
    description:
      "Al dar una cita se elige el tipo, y con él lo que dura. Se puede cambiar en cada cita.",
  },
  {
    key: "consultation",
    title: "Para la consulta",
    description:
      "Las listas que se usan en la ficha del paciente y el texto de protección de datos.",
    optional: true,
  },
  {
    key: "summary",
    title: "Resumen",
    description: "Lo que ya está listo y lo que falta.",
  },
];

// El horario de cada profesional solo tiene sentido si hay varios: con uno,
// el de la clínica es el suyo.
export function setupSteps(practitioners: number): SetupStep[] {
  return STEPS.filter(
    (step) => step.key !== "professionals" || practitioners > 1,
  );
}

// El paso pedido en la dirección o, sin ninguno válido, el primero que falta
// por revisar: así se sigue donde se dejó.
export function currentStep(
  steps: SetupStep[],
  confirmed: string[],
  requested?: string,
): SetupStep {
  return (
    steps.find((step) => step.key === requested) ??
    steps.find((step) => !confirmed.includes(step.key)) ??
    steps[steps.length - 1]
  );
}

export function stepHref(key: SetupStepKey): string {
  return `/setup?step=${key}`;
}

export function neighbours(
  steps: SetupStep[],
  key: SetupStepKey,
): { previous?: SetupStepKey; next: SetupStepKey } {
  const index = steps.findIndex((step) => step.key === key);
  return {
    previous: steps[index - 1]?.key,
    next: steps[index + 1]?.key ?? "summary",
  };
}

// En qué paso se resuelve cada cosa de la puesta en marcha. Lo de WhatsApp no
// está: tiene su propio asistente en Configuración.
const STEP_OF_ITEM: Record<string, ConfirmableStep> = {
  "clinic-hours": "hours",
  holidays: "hours",
  practitioner: "team",
  "appointment-type": "appointment-types",
  pdf: "clinic",
  "pdf-extra": "clinic",
  "privacy-notice": "consultation",
  antecedentes: "consultation",
  insurers: "consultation",
};

export function itemHref(item: SetupItem): string {
  const step = STEP_OF_ITEM[item.key];
  return step ? stepHref(step) : item.href;
}

// Lo obligatorio de un paso que aún no está, aunque ya se haya pasado por él:
// guardar «Tu clínica» sin dirección no la deja lista.
export function missingIn(step: SetupStepKey, setup: SetupState): SetupItem[] {
  return setup.milestones
    .flatMap((milestone) => milestone.items)
    .filter(
      (item) => item.required && !item.done && STEP_OF_ITEM[item.key] === step,
    );
}

// «sin dirección ni teléfono»: salen en los informes y recetas, pero se puede
// seguir sin ponerlos. null: están los dos.
export function withoutContact({
  address,
  phone,
}: Pick<ClinicProfile, "address" | "phone">): string | null {
  const missing = [
    !address?.trim() && "dirección",
    !phone?.trim() && "teléfono",
  ].filter(Boolean);
  return missing.length > 0 ? `sin ${missing.join(" ni ")}` : null;
}

// El horario de cada uno para el resumen: quien tiene algo propio, en su línea.
export function practitionerHours(
  practitioners: { id: string; name: string }[],
  schedules: Pick<PractitionerSchedules, "practitioners" | "periods">,
): string[] {
  const daysOf = (id: string) =>
    schedules.practitioners.find((s) => s.practitionerId === id)?.days;
  const hasPeriods = (id: string) =>
    schedules.periods.some((period) => period.practitionerId === id);
  const hasOwn = (id: string) => !!daysOf(id) || hasPeriods(id);

  const own = practitioners
    .filter(({ id }) => hasOwn(id))
    .map(({ id, name }) => {
      const days = daysOf(id);
      const base = days
        ? weekSummary(days) || "ningún día"
        : "el de la clínica";
      return `${name}: ${base}${hasPeriods(id) ? ", con turnos por fechas" : ""}`;
    });
  if (own.length === 0) return ["Todos siguen el de la clínica"];
  const rest = practitioners.filter((p) => !hasOwn(p.id));
  if (rest.length === 0) return own;
  return [
    ...own,
    rest.length === 1
      ? `${rest[0].name}: el de la clínica`
      : "Los demás siguen el de la clínica",
  ];
}

// Si se dejó a medias, Inicio ofrece seguir. A una clínica anterior al
// asistente (null) no se le insiste: lo tiene en Configuración.
export function canResumeAssistant(state: SetupState): boolean {
  const { status } = state.assistant;
  return status === "pending" || status === "later";
}

// «Solo yo», «Yo y más profesionales» o «Yo no, otros».
export type TeamChoice = "solo" | "shared" | "others";

// Lo que ya se sabe de la clínica. Sin nadie todavía, no se marca ninguna: la
// elige la persona.
export function initialTeamChoice(
  iPractice: boolean,
  otherPractitioners: number,
): TeamChoice | null {
  if (iPractice) return otherPractitioners > 0 ? "shared" : "solo";
  return otherPractitioners > 0 ? "others" : null;
}

// Por qué no se puede seguir con esa respuesta (null: se puede).
export function teamProblem(
  choice: TeamChoice | null,
  otherPractitioners: number,
): string | null {
  if (!choice) return "Elige quién pasa consulta.";
  if (choice === "solo" && otherPractitioners > 0) {
    return "Ya hay más profesionales dados de alta: elige «Yo y más profesionales».";
  }
  if (choice !== "solo" && otherPractitioners === 0) {
    return "Añade al menos a un profesional para seguir.";
  }
  return null;
}
