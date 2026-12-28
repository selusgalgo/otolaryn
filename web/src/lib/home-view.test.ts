import { describe, expect, it } from "vitest";
import { homeViews, resolveHomeView } from "./home-view";

describe("qué enseña Inicio a cada uno", () => {
  it.each([
    ["profesional", null, ["doctor"]],
    ["recepcion", null, ["desk"]],
    ["admin", null, ["clinic"]],
    ["admin", "profesional", ["doctor", "clinic"]],
    ["admin", "recepcion", ["desk", "clinic"]],
  ] as const)("%s con función %s → %j", (role, staffFunction, expected) => {
    expect(homeViews({ role, staffFunction })).toEqual(expected);
  });

  it("la de la dirección solo vale si le corresponde", () => {
    const both = homeViews({ role: "admin", staffFunction: "profesional" });
    expect(resolveHomeView(both, "clinic")).toBe("clinic");
    expect(resolveHomeView(both)).toBe("doctor");
    const doctor = homeViews({ role: "profesional", staffFunction: null });
    expect(resolveHomeView(doctor, "clinic")).toBe("doctor");
  });
});
