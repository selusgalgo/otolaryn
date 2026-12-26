import { describe, expect, it } from "vitest";
import { firstRecordGaps, isBlankRecord } from "./patient-first-record";

const empty = {
  drugAllergies: null,
  drugAllergiesStatus: "sin_preguntar" as const,
  currentMedications: null,
  notes: null,
};
const marked = [{ antecedenteTypeId: "t1" }];

describe("firstRecordGaps", () => {
  it("una ficha sin nada clínico está por completar entera", () => {
    const gaps = firstRecordGaps(empty, []);
    expect(gaps).toEqual([
      "alergias",
      "medicación",
      "antecedentes",
      "resumen clínico",
    ]);
    expect(isBlankRecord(gaps)).toBe(true);
    // Un resumen clínico que solo es HTML vacío no cuenta.
    expect(firstRecordGaps({ ...empty, notes: "<p></p>" }, [])).toEqual(gaps);
  });

  // Antes, con contestar las alergias al firmar ya no se ofrecía completarla.
  it("con algo rellenado dice solo lo que falta", () => {
    const gaps = firstRecordGaps(
      { ...empty, drugAllergiesStatus: "sin_alergias" },
      [],
    );
    expect(gaps).toEqual(["medicación", "antecedentes", "resumen clínico"]);
    expect(isBlankRecord(gaps)).toBe(false);
    expect(
      firstRecordGaps(
        { ...empty, currentMedications: "Omeprazol", notes: "<p>Otitis</p>" },
        marked,
      ),
    ).toEqual(["alergias"]);
  });

  it("no reclama el resumen si es lo único que falta", () => {
    expect(
      firstRecordGaps(
        {
          ...empty,
          drugAllergiesStatus: "sin_alergias",
          currentMedications: "Omeprazol",
        },
        marked,
      ),
    ).toEqual([]);
  });
});
