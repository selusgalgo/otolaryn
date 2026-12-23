import { describe, expect, it } from "vitest";
import {
  canWriteDraft,
  responsibleLabel,
  writtenByLabel,
} from "./consultation-people";

// Fase 1 · autoría: la consulta muestra a su profesional responsable y, si la
// escribió otra persona, quién.
const base = {
  authorUserId: "a",
  authorName: "Lucía Recepción",
  practitionerUserId: "p",
  practitionerName: "Ana Pérez",
  practitionerHonorific: "Dra." as const,
};

describe("consultation-people", () => {
  it("el doctor de la consulta es el responsable, no quien la escribió", () => {
    expect(responsibleLabel(base)).toBe("Dra. Ana Pérez");
    expect(writtenByLabel(base)).toBe("Escrita por Lucía Recepción");
  });

  it("si la escribió el propio responsable no se repite", () => {
    expect(
      writtenByLabel({ ...base, authorUserId: "p", authorName: "Ana Pérez" }),
    ).toBeNull();
  });

  it("un borrador sin responsable no se atribuye a nadie", () => {
    expect(
      responsibleLabel({
        ...base,
        practitionerUserId: null,
        practitionerName: null,
        practitionerHonorific: null,
      }),
    ).toBeNull();
  });

  it("continúan el borrador quien lo escribe y su responsable", () => {
    expect(canWriteDraft(base, "a")).toBe(true);
    expect(canWriteDraft(base, "p")).toBe(true);
    expect(canWriteDraft(base, "otro")).toBe(false);
    expect(canWriteDraft(base, undefined)).toBe(false);
  });
});
