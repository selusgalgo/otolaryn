import { describe, expect, it } from "vitest";
import {
  agendaHref,
  isAgendaView,
  monthRange,
  resolveActiveDay,
  shiftDays,
  shiftMonth,
  weekDays,
} from "./agenda-period";

const today = "2030-01-15";

describe("resolveActiveDay", () => {
  it("usa ?date= si es una fecha válida", () => {
    expect(resolveActiveDay({ date: "2030-01-22" }, today)).toBe("2030-01-22");
    expect(resolveActiveDay({ date: "2030-03-04" }, today)).toBe("2030-03-04");
  });

  it("sin fecha es hoy en el mes actual y el día 1 en otro", () => {
    expect(resolveActiveDay({}, today)).toBe(today);
    expect(resolveActiveDay({ from: "2030-01-01" }, today)).toBe(today);
    expect(resolveActiveDay({ from: "2030-02-01" }, today)).toBe("2030-02-01");
  });

  it("ignora fechas que no existen", () => {
    expect(resolveActiveDay({ date: "2030-02-31" }, today)).toBe(today);
  });
});

describe("monthRange y shiftMonth", () => {
  it("cubre el mes entero", () => {
    expect(monthRange("2030-02-10")).toEqual({
      from: "2030-02-01",
      to: "2030-02-28",
    });
  });

  it("cambia de mes y de año sin saltarse los meses cortos", () => {
    expect(shiftMonth("2030-01-31", 1)).toBe("2030-02-28");
    expect(shiftMonth("2030-01-15", -1)).toBe("2029-12-15");
    expect(shiftMonth("2029-12-31", 1)).toBe("2030-01-31");
  });
});

describe("agendaHref", () => {
  it("lleva el día y, si lo hay, el profesional", () => {
    expect(agendaHref("2030-01-17")).toBe("/appointments?date=2030-01-17");
    expect(agendaHref("2030-01-17", "doc")).toBe(
      "/appointments?date=2030-01-17&practitionerId=doc",
    );
  });
});

describe("vistas por horas", () => {
  it("la semana va de lunes a domingo", () => {
    expect(weekDays("2030-01-15")).toEqual([
      "2030-01-14",
      "2030-01-15",
      "2030-01-16",
      "2030-01-17",
      "2030-01-18",
      "2030-01-19",
      "2030-01-20",
    ]);
    expect(weekDays("2030-01-20")[0]).toBe("2030-01-14");
    expect(weekDays("2030-01-14")[0]).toBe("2030-01-14");
  });

  it("se mueve por días, también entre meses", () => {
    expect(shiftDays("2030-01-31", 1)).toBe("2030-02-01");
    expect(shiftDays("2030-03-01", -7)).toBe("2030-02-22");
  });

  it("el enlace lleva la vista salvo la del mes", () => {
    expect(agendaHref("2030-01-17", undefined, "week")).toBe(
      "/appointments?date=2030-01-17&view=week",
    );
    expect(agendaHref("2030-01-17", "doc", "day")).toBe(
      "/appointments?date=2030-01-17&view=day&practitionerId=doc",
    );
    expect(agendaHref("2030-01-17", "doc", "month")).toBe(
      "/appointments?date=2030-01-17&practitionerId=doc",
    );
    expect(isAgendaView("week")).toBe(true);
    expect(isAgendaView("year")).toBe(false);
  });
});
