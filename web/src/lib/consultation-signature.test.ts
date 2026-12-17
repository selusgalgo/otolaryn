import { describe, expect, it } from "vitest";
import { signatureLabel } from "./consultation-signature";

const base = {
  authorUserId: "u9",
  authorName: "Marta Ruiz",
  practitionerUserId: "u1",
  practitionerName: "Ana Pérez",
  practitionerHonorific: "Dra." as const,
};

describe("signatureLabel", () => {
  it("firmada: el responsable (quien firma), con fecha y hora de la clínica", () => {
    expect(
      signatureLabel({
        ...base,
        status: "firmada",
        // 23:10 UTC del 16 = 00:10 del 17 en Madrid.
        signedAt: "2026-12-16T23:10:00.000Z",
      }),
    ).toBe("Firmada por Dra. Ana Pérez el 17/12/2026 a las 00:10");
  });

  it("anterior a la firma: nunca como firmada ni con firmante", () => {
    const label = signatureLabel({
      ...base,
      status: "historica",
      signedAt: null,
    });
    expect(label).toBe("Anterior a la firma");
    expect(label).not.toMatch(/Firmada|Pérez/);
  });

  it("borrador: sin línea de firma", () => {
    expect(
      signatureLabel({ ...base, status: "borrador", signedAt: null }),
    ).toBeNull();
  });
});
