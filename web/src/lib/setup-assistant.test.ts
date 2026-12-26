import { describe, expect, it } from "vitest";
import {
  currentStep,
  initialTeamChoice,
  itemHref,
  neighbours,
  setupSteps,
  teamProblem,
} from "./setup-assistant";

const keys = (practitioners: number) =>
  setupSteps(practitioners).map((step) => step.key);

describe("pasos del asistente", () => {
  it("el horario de cada profesional solo sale si hay varios", () => {
    expect(keys(1)).not.toContain("professionals");
    expect(keys(2)).toContain("professionals");
  });

  it("sigue en el primero sin revisar, o en el que se pide", () => {
    const steps = setupSteps(1);
    expect(currentStep(steps, []).key).toBe("clinic");
    expect(currentStep(steps, ["clinic", "hours"]).key).toBe("team");
    expect(currentStep(steps, [], "hours").key).toBe("hours");
    // Uno que no existe, o que no toca con un solo profesional.
    expect(currentStep(steps, ["clinic"], "x").key).toBe("team");
    expect(currentStep(steps, ["clinic"], "professionals").key).toBe("team");
    expect(currentStep(steps, keys(1)).key).toBe("summary");
  });

  it("el anterior y el siguiente se saltan lo que no toca", () => {
    expect(neighbours(setupSteps(1), "hours")).toEqual({
      previous: "team",
      next: "appointment-types",
    });
    expect(neighbours(setupSteps(2), "hours").next).toBe("professionals");
    expect(neighbours(setupSteps(1), "clinic").previous).toBeUndefined();
  });

  it("lo que falta lleva a su paso, y WhatsApp a Configuración", () => {
    const item = { label: "x", done: false, required: true };
    expect(itemHref({ ...item, key: "clinic-hours", href: "/settings" })).toBe(
      "/setup?step=hours",
    );
    expect(
      itemHref({
        ...item,
        key: "whatsapp-open",
        href: "/settings#whatsapp-booking",
      }),
    ).toBe("/settings#whatsapp-booking");
  });
});

describe("quién pasa consulta", () => {
  it("parte de lo que ya hay, sin elegir nada en una clínica vacía", () => {
    expect(initialTeamChoice(false, 0)).toBeNull();
    expect(initialTeamChoice(true, 0)).toBe("solo");
    expect(initialTeamChoice(true, 1)).toBe("shared");
    expect(initialTeamChoice(false, 2)).toBe("others");
  });

  it("no deja seguir sin nadie que pase consulta ni con una respuesta que no cuadra", () => {
    expect(teamProblem(null, 0)).toMatch(/Elige/);
    expect(teamProblem("others", 0)).toMatch(/Añade/);
    expect(teamProblem("shared", 0)).toMatch(/Añade/);
    expect(teamProblem("solo", 1)).toMatch(/Ya hay más/);
    expect(teamProblem("solo", 0)).toBeNull();
    expect(teamProblem("others", 1)).toBeNull();
  });
});
