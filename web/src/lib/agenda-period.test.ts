import { describe, expect, it } from "vitest";
import { periodHref, resolveAnchor } from "./agenda-period";

const today = "2030-01-15";

describe("resolveAnchor", () => {
  it("en Mes usa ?date= si es una fecha válida", () => {
    expect(resolveAnchor("month", { date: "2030-01-22" }, today)).toBe(
      "2030-01-22",
    );
    expect(resolveAnchor("month", { date: "2030-03-04" }, today)).toBe(
      "2030-03-04",
    );
  });

  it("en Mes sin fecha es hoy en el mes actual y el día 1 en otro", () => {
    expect(resolveAnchor("month", {}, today)).toBe(today);
    expect(resolveAnchor("month", { from: "2030-01-01" }, today)).toBe(today);
    expect(resolveAnchor("month", { from: "2030-02-01" }, today)).toBe(
      "2030-02-01",
    );
  });

  it("ignora fechas que no existen", () => {
    expect(resolveAnchor("month", { date: "2030-02-31" }, today)).toBe(today);
  });

  it("en Día y Semana sin fecha parte de from o de hoy", () => {
    expect(resolveAnchor("day", { from: "2030-02-05" }, today)).toBe(
      "2030-02-05",
    );
    expect(resolveAnchor("week", {}, today)).toBe(today);
  });
});

describe("periodHref", () => {
  it("lleva la vista, el día, el rango y el profesional", () => {
    const params = new URLSearchParams(
      periodHref("week", "2030-01-17", "doc").split("?")[1],
    );
    expect(params.get("view")).toBe("week");
    expect(params.get("date")).toBe("2030-01-17");
    expect(params.get("from")).toBe("2030-01-14");
    expect(params.get("to")).toBe("2030-01-20");
    expect(params.get("practitionerId")).toBe("doc");
  });
});
