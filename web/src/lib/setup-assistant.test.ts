import { describe, expect, it } from "vitest";
import type { DaySchedule, SetupItem, SetupState } from "./types";
import {
  currentStep,
  initialTeamChoice,
  itemHref,
  missingIn,
  neighbours,
  practitionerHours,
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

describe("lo que falta en cada paso", () => {
  const item = (key: string, done: boolean, required = true): SetupItem => ({
    key,
    label: key,
    done,
    required,
    href: "/settings",
  });
  const setup: SetupState = {
    showOnDashboard: true,
    assistant: { status: "pending", confirmedSteps: ["clinic"] },
    milestones: [
      {
        key: "agenda",
        title: "Lista para dar citas",
        optional: false,
        status: "in_progress",
        items: [item("clinic-hours", true), item("holidays", false, false)],
      },
      {
        key: "consultation",
        title: "Lista para pasar consulta",
        optional: false,
        status: "in_progress",
        items: [item("pdf", false), item("pdf-extra", false, false)],
      },
    ],
  };

  it("solo cuenta lo obligatorio, en el paso donde se resuelve", () => {
    expect(missingIn("clinic", setup).map((i) => i.key)).toEqual(["pdf"]);
    // Los festivos de la comunidad son una recomendación.
    expect(missingIn("hours", setup)).toEqual([]);
    expect(missingIn("summary", setup)).toEqual([]);
  });
});

describe("horario de cada profesional", () => {
  const days = (last: number): DaySchedule[] =>
    [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      slots: weekday <= last ? [{ startTime: "09:00", endTime: "13:00" }] : [],
    }));
  const people = [
    { id: "ana", name: "Dra. Ana" },
    { id: "luis", name: "Dr. Luis" },
    { id: "eva", name: "Dra. Eva" },
  ];
  const period = (practitionerId: string) => ({
    id: practitionerId,
    practitionerId,
    startsOn: "2030-01-01",
    endsOn: "2030-01-31",
    days: days(0),
  });

  it("dice el de quien tiene uno propio y que los demás siguen el de la clínica", () => {
    expect(
      practitionerHours(people, { practitioners: [], periods: [] }),
    ).toEqual(["Todos siguen el de la clínica"]);
    expect(
      practitionerHours(people, {
        practitioners: [{ practitionerId: "luis", days: days(4) }],
        periods: [period("ana"), period("luis")],
      }),
    ).toEqual([
      "Dra. Ana: el de la clínica, con turnos por fechas",
      "Dr. Luis: lunes a viernes, de 09:00 a 13:00, con turnos por fechas",
      "Dra. Eva: el de la clínica",
    ]);
    expect(
      practitionerHours(people, {
        practitioners: [{ practitionerId: "luis", days: days(4) }],
        periods: [],
      }),
    ).toEqual([
      "Dr. Luis: lunes a viernes, de 09:00 a 13:00",
      "Los demás siguen el de la clínica",
    ]);
  });

  it("si solo queda uno sin horario propio, lo nombra", () => {
    expect(
      practitionerHours(people.slice(0, 2), {
        practitioners: [{ practitionerId: "luis", days: days(4) }],
        periods: [],
      }),
    ).toEqual([
      "Dr. Luis: lunes a viernes, de 09:00 a 13:00",
      "Dra. Ana: el de la clínica",
    ]);
  });

  it("el paso no dice que todos sigan el de la clínica: puede no ser así", () => {
    const step = setupSteps(2).find(({ key }) => key === "professionals")!;
    expect(step.description).not.toMatch(/^Todos/);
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
