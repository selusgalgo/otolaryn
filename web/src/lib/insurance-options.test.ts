import { describe, expect, it } from "vitest";
import {
  choosableInsuranceOptions,
  type InsuranceOption,
} from "./insurance-options";

const OPTIONS: InsuranceOption[] = [
  { id: "asisa", label: "Asisa", active: true },
  { id: "caser", label: "Caser antigua", active: false },
];

describe("choosableInsuranceOptions", () => {
  it("una ficha nueva solo ofrece las activas", () => {
    expect(choosableInsuranceOptions(OPTIONS).map((o) => o.id)).toEqual([
      "asisa",
    ]);
  });

  it("la ficha que ya tiene una desactivada la sigue viendo, para no perderla al guardar", () => {
    expect(
      choosableInsuranceOptions(OPTIONS, "caser").map((o) => o.id),
    ).toEqual(["asisa", "caser"]);
  });

  it("sin lista, nada", () => {
    expect(choosableInsuranceOptions(null)).toEqual([]);
  });
});
