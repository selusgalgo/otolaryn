import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { latestBirthDate } from "./birth-date";

describe("latestBirthDate", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Las 00:30 del 27 en la clínica.
    vi.setSystemTime(new Date("2026-12-26T23:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("hoy, en la hora de la clínica", () => {
    expect(latestBirthDate()).toBe("2026-12-27");
    expect(latestBirthDate("1984-05-04")).toBe("2026-12-27");
  });

  it("sin tope si la ficha ya la tiene futura, para poder editar lo demás", () => {
    expect(latestBirthDate("2030-05-04")).toBeUndefined();
  });
});
