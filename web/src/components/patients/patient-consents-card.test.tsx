import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PatientConsentSummary, PatientConsentsView } from "@/lib/types";
import { PatientConsentsCard } from "./patient-consents-card";

vi.mock("@/lib/actions/consents", () => ({
  signConsentAction: vi.fn(),
  revokeConsentAction: vi.fn(),
}));

const consent = (
  over: Partial<PatientConsentSummary> = {},
): PatientConsentSummary => ({
  id: "c1",
  kind: "informativa",
  title: "Protección de datos",
  templateVersion: 1,
  accepted: true,
  signerType: "paciente",
  signerName: "Lucía Martín",
  representativeRelation: null,
  signatureMethod: "trazo",
  collectedByName: "Nuria Serra",
  signedAt: "2026-12-23T09:05:00.000Z",
  revokedAt: null,
  revokedByName: null,
  canRead: true,
  canRevoke: true,
  ...over,
});

const notice = {
  id: "n1",
  kind: "informativa" as const,
  title: "Protección de datos",
  body: "Texto.",
  version: 1,
};

const renderCard = (view: PatientConsentsView, isAdmin = false) =>
  render(
    <PatientConsentsCard
      patientId="p1"
      patientName="Lucía Martín"
      view={view}
      isAdmin={isAdmin}
    />,
  );

describe("consentimientos en la ficha", () => {
  it("avisa si falta la cláusula informativa y ofrece recogerla", () => {
    renderCard({ consents: [], templates: [notice], privacyNotice: "pending" });
    expect(
      screen.getByText(
        "Falta que firme la cláusula informativa de protección de datos.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Recogerla ahora" }),
    ).toBeInTheDocument();
  });

  it("solo ofrece el PDF y revocar a quien puede", () => {
    renderCard({
      consents: [
        consent(),
        consent({
          id: "c2",
          kind: "procedimiento",
          title: "Amigdalectomía",
          canRead: false,
          canRevoke: false,
        }),
      ],
      templates: [notice],
      privacyNotice: "signed",
    });
    const [own, procedure] = screen.getAllByRole("listitem");
    expect(
      within(own).getByRole("link", { name: "PDF de «Protección de datos»" }),
    ).toHaveAttribute("href", "/patients/p1/consents/c1/pdf");
    expect(
      within(own).getByRole("button", { name: "Revocar: Protección de datos" }),
    ).toBeInTheDocument();
    expect(within(procedure).queryByRole("link")).toBeNull();
    expect(within(procedure).queryByRole("button")).toBeNull();
    expect(within(own).getByText("Vigente")).toBeInTheDocument();
  });

  it("dice qué está revocado y qué no se acepta", () => {
    renderCard({
      consents: [
        consent({
          revokedAt: "2026-12-24T16:30:00.000Z",
          canRevoke: false,
        }),
        consent({ id: "c3", kind: "comunicaciones", accepted: false }),
      ],
      templates: [],
      privacyNotice: "pending",
    });
    expect(screen.getByText("Revocado el 24/12/2026")).toBeInTheDocument();
    expect(screen.getByText("No acepta")).toBeInTheDocument();
  });

  it("al administrador le lleva al registro de accesos de la ficha", () => {
    renderCard({ consents: [], templates: [], privacyNotice: "none" }, true);
    expect(
      screen.getByRole("link", { name: "Ver quién ha accedido a esta ficha" }),
    ).toHaveAttribute("href", "/users/access-log?patientId=p1");
    expect(
      screen.getByRole("link", { name: "Añadirla en Configuración" }),
    ).toHaveAttribute("href", "/settings#consents");
  });

  it("a los demás no", () => {
    renderCard({ consents: [], templates: [], privacyNotice: "none" });
    expect(screen.queryByRole("link")).toBeNull();
    expect(
      screen.getByText("La clínica aún no tiene textos para firmar."),
    ).toBeInTheDocument();
  });
});
