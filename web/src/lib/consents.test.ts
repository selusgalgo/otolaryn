import { describe, expect, it } from "vitest";
import type { AccessLogRow, PatientConsentSummary } from "@/lib/types";
import {
  accessLogBack,
  allowsRefusal,
  describeAccess,
  formatConsentDateTime,
  groupConsents,
  signedTemplates,
} from "./consents";

const row = (over: Partial<AccessLogRow>): AccessLogRow => ({
  id: "r1",
  occurredAt: "2026-12-23T09:05:00.000Z",
  userId: "u1",
  userName: "Nuria Serra",
  userRole: "recepcion",
  patientId: "p1",
  patientName: "Lucía Martín",
  clinicalEntryId: null,
  visitDate: null,
  action: "ficha",
  detail: null,
  ...over,
});

describe("registro de accesos", () => {
  it("desde una ficha vuelve a la ficha; si no, a Usuarios", () => {
    expect(accessLogBack("p1")).toEqual({
      href: "/patients/p1",
      label: "Volver a la ficha",
    });
    expect(accessLogBack()).toEqual({
      href: "/users",
      label: "Volver a Usuarios",
    });
  });

  it("dice qué hizo cada acceso", () => {
    expect(describeAccess(row({}))).toBe("Abrió la ficha");
    expect(
      describeAccess(
        row({
          action: "consulta",
          clinicalEntryId: "e1",
          visitDate: "2026-12-12T09:00:00.000Z",
        }),
      ),
    ).toBe("Abrió la consulta del 12/12/2026");
    expect(
      describeAccess(
        row({
          action: "pdf",
          detail: "tratamiento",
          clinicalEntryId: "e1",
          visitDate: "2026-12-12T09:00:00.000Z",
        }),
      ),
    ).toBe(
      "Descargó o imprimió el PDF del tratamiento de la consulta del 12/12/2026",
    );
    expect(describeAccess(row({ action: "pdf", detail: "ficha" }))).toBe(
      "Descargó o imprimió el PDF de la ficha",
    );
  });

  it("la hora es la de la clínica, con el año completo", () => {
    expect(formatConsentDateTime("2026-07-01T22:30:00.000Z")).toBe(
      "02/07/2026, 00:30",
    );
  });

  it("solo las autorizaciones admiten «No acepta»", () => {
    expect(allowsRefusal("comunicaciones")).toBe(true);
    expect(allowsRefusal("informativa")).toBe(false);
  });
});

const consent = (
  over: Partial<PatientConsentSummary>,
): PatientConsentSummary => ({
  id: "c1",
  templateId: "t1",
  kind: "comunicaciones",
  title: "Avisos",
  templateVersion: 1,
  accepted: true,
  signerType: "paciente",
  signerName: "Lucía Martín",
  representativeRelation: null,
  signatureMethod: "trazo",
  collectedByName: "Nuria Serra",
  signedAt: "2026-12-20T09:00:00.000Z",
  revokedAt: null,
  revokedByName: null,
  canRead: true,
  canRevoke: true,
  ...over,
});

describe("firmas de la ficha", () => {
  it("agrupa las firmas de cada documento: la más reciente manda y las demás quedan de historial", () => {
    // La API las da de la más reciente a la más antigua.
    const groups = groupConsents([
      consent({ id: "c3", templateId: "t1", accepted: true }),
      consent({ id: "c2", templateId: "t2", kind: "informativa" }),
      consent({ id: "c1", templateId: "t1", accepted: false }),
    ]);
    expect(
      groups.map((g) => [g.current.id, g.history.map((c) => c.id)]),
    ).toEqual([
      ["c3", ["c1"]],
      ["c2", []],
    ]);
  });

  it("si el texto ya no existe, agrupa por tipo y título", () => {
    const groups = groupConsents([
      consent({ id: "c2", templateId: null }),
      consent({ id: "c1", templateId: null }),
      consent({ id: "c0", templateId: null, title: "Otro" }),
    ]);
    expect(groups.map((g) => g.current.id)).toEqual(["c2", "c0"]);
  });

  it("un documento está firmado si su última firma no está revocada (también si no acepta)", () => {
    const signed = signedTemplates([
      consent({ id: "c3", templateId: "t1", accepted: false }),
      consent({
        id: "c2",
        templateId: "t2",
        revokedAt: "2026-12-21T09:00:00.000Z",
      }),
      consent({ id: "c1", templateId: "t2" }),
    ]);
    expect([...signed.entries()]).toEqual([["t1", "2026-12-20T09:00:00.000Z"]]);
  });
});
