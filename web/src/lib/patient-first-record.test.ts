import { describe, expect, it } from "vitest";
import { needsFirstRecord } from "./patient-first-record";

const empty = {
  drugAllergies: null,
  drugAllergiesStatus: "sin_preguntar" as const,
  currentMedications: null,
  notes: null,
};

describe("needsFirstRecord", () => {
  it("una ficha sin nada clínico está por completar", () => {
    expect(needsFirstRecord(empty, [])).toBe(true);
    // Un resumen clínico que solo es HTML vacío no cuenta.
    expect(needsFirstRecord({ ...empty, notes: "<p></p>" }, [])).toBe(true);
  });

  it("deja de estarlo en cuanto hay algo", () => {
    expect(
      needsFirstRecord({ ...empty, drugAllergiesStatus: "sin_alergias" }, []),
    ).toBe(false);
    expect(
      needsFirstRecord({ ...empty, currentMedications: "Omeprazol" }, []),
    ).toBe(false);
    expect(needsFirstRecord({ ...empty, notes: "<p>Otitis</p>" }, [])).toBe(
      false,
    );
    expect(needsFirstRecord(empty, [{ antecedenteTypeId: "t1" }])).toBe(false);
  });
});
