import { describe, expect, it } from "vitest";
import { describeDay, halfState, shiftMonth } from "./roster";
import type { RosterPractitionerDay } from "./types";

const day = (
  slots: string,
  extra: Partial<RosterPractitionerDay> = {},
): RosterPractitionerDay => ({
  date: "2027-01-04",
  slots: slots
    .split(" ")
    .filter(Boolean)
    .map((slot) => {
      const [startTime, endTime] = slot.split("-");
      return { startTime, endTime };
    }),
  period: false,
  absences: [],
  ...extra,
});
const wholeDay = { startTime: null, endTime: null };

describe("halfState", () => {
  it("separa la mañana de la tarde por las 15:00", () => {
    const split = day("09:00-14:00 16:00-20:00");
    expect(halfState(split, [], "morning")).toBe("work");
    expect(halfState(split, [], "afternoon")).toBe("work");
    expect(halfState(day("16:00-20:00"), [], "morning")).toBe("off");
    // Un tramo de 9 a 20 cuenta en las dos.
    expect(halfState(day("09:00-20:00"), [], "afternoon")).toBe("work");
    expect(halfState(day(""), [], "morning")).toBe("off");
  });

  it("distingue una ausencia de todas las horas de una de unas pocas", () => {
    const split = day("09:00-14:00 16:00-20:00", {
      absences: [{ startTime: "16:00", endTime: "18:00" }],
    });
    expect(halfState(split, [], "morning")).toBe("work");
    expect(halfState(split, [], "afternoon")).toBe("partial");
    const away = day("09:00-14:00", { absences: [wholeDay] });
    expect(halfState(away, [], "morning")).toBe("absent");
    // Dos ausencias que juntas tapan todo el tramo.
    const covered = day("09:00-14:00", {
      absences: [
        { startTime: "09:00", endTime: "12:00" },
        { startTime: "11:00", endTime: "14:00" },
      ],
    });
    expect(halfState(covered, [], "morning")).toBe("absent");
  });

  it("un festivo o cierre manda sobre lo demás", () => {
    const split = day("09:00-14:00 16:00-20:00", { absences: [wholeDay] });
    expect(halfState(split, [wholeDay], "morning")).toBe("closure");
    expect(
      halfState(split, [{ startTime: "16:00", endTime: "20:00" }], "morning"),
    ).toBe("absent");
    // Quien no trabaja ese día no se ve afectado.
    expect(halfState(day(""), [wholeDay], "morning")).toBe("off");
  });
});

describe("describeDay", () => {
  it("dice las horas de cada mitad, el turno, las ausencias y el festivo", () => {
    expect(
      describeDay(
        day("09:00-14:00 16:00-20:00", {
          period: true,
          absences: [{ startTime: "16:00", endTime: "18:00" }],
        }),
        [],
      ),
    ).toBe(
      "Mañana de 9:00 a 14:00 · Tarde de 16:00 a 20:00 · Turno por fechas · Ausente de 16:00 a 18:00",
    );
    expect(describeDay(day(""), [{ ...wholeDay, holiday: "Año Nuevo" }])).toBe(
      "Festivo: Año Nuevo",
    );
    expect(describeDay(day("09:00-13:00", { absences: [wholeDay] }), [])).toBe(
      "Mañana de 9:00 a 13:00 · Ausente todo el día",
    );
  });
});

describe("describeDay en un festivo", () => {
  it("no da horas de consulta si la clínica cierra todo el día", () => {
    expect(
      describeDay(day("16:00-20:00", { period: true }), [
        { ...wholeDay, holiday: "Año Nuevo" },
      ]),
    ).toBe("Festivo: Año Nuevo · Turno por fechas");
    expect(
      describeDay(day("09:00-14:00"), [{ ...wholeDay, holiday: null }]),
    ).toBe("Clínica cerrada");
    // Un cierre de unas horas sí deja ver el resto del día.
    expect(
      describeDay(day("09:00-14:00"), [
        { startTime: "12:00", endTime: "14:00", holiday: null },
      ]),
    ).toBe("Mañana de 9:00 a 14:00 · Clínica cerrada de 12:00 a 14:00");
  });
});

describe("shiftMonth", () => {
  it("cambia de año al pasar de diciembre a enero y al revés", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
});
