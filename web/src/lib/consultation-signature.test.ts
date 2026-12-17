import { describe, expect, it } from "vitest";
import {
  offerNextAppointment,
  responsibleLockHint,
  signatureLabel,
} from "./consultation-signature";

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

describe("responsibleLockHint: quién puede cambiar el responsable del borrador", () => {
  const draft = { practitionerUserId: "u1", authorUserId: "u9" };

  it("quien lo escribe lo cambia", () => {
    expect(
      responsibleLockHint(draft, { meId: "u9", reassigned: false }),
    ).toBeUndefined();
  });

  it("su responsable (otra persona) no lo cambia", () => {
    expect(
      responsibleLockHint(draft, { meId: "u1", reassigned: false }),
    ).toMatch(/Lo eligió quien escribe la consulta/);
  });

  // Visto en el navegador: tras reasignar, el autor seguía pudiendo tocar el
  // selector (y su autoguardado deshacía la reasignación).
  it("reasignado, tampoco quien lo escribe: solo otra reasignación", () => {
    expect(
      responsibleLockHint(draft, { meId: "u9", reassigned: true }),
    ).toMatch(/reasignó/);
  });
});

describe("offerNextAppointment: el aviso de «Dar la próxima cita»", () => {
  // Visto en el navegador: al profesional que firmaba no le salía, porque el
  // aviso dependía de la lista de profesionales (que él no recibe).
  it("sale al volver de firmar, sin depender de quién firma", () => {
    expect(offerNextAppointment("1", { status: "firmada" })).toBe(true);
  });

  it("no sale sin acabar de firmar ni en una anterior a la firma", () => {
    expect(offerNextAppointment(undefined, { status: "firmada" })).toBe(false);
    expect(offerNextAppointment("1", { status: "historica" })).toBe(false);
  });
});
