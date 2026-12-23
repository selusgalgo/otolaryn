import { describe, expect, it } from "vitest";
import type { AccessLogRow } from "@/lib/types";
import {
  allowsRefusal,
  describeAccess,
  formatConsentDateTime,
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
