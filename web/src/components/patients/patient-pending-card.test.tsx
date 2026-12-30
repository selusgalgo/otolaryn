import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PatientConsentsView } from "@/lib/types";
import { PatientPendingCard } from "./patient-pending-card";

vi.mock("@/lib/actions/consents", () => ({ signConsentAction: vi.fn() }));

const notice = {
  id: "n1",
  kind: "informativa" as const,
  title: "Protección de datos",
  body: "Texto.",
  version: 1,
};
const pending: PatientConsentsView = {
  consents: [],
  templates: [notice],
  privacyNotice: "pending",
};
const signed: PatientConsentsView = { ...pending, privacyNotice: "signed" };

const renderCard = (consents: PatientConsentsView, missing: string | null) =>
  render(
    <PatientPendingCard
      patientId="p1"
      patientName="Lucía Martín"
      consents={consents}
      missing={missing}
    />,
  );

// Revisión de UX (bloque B2): la cláusula sin firmar y la ficha sin completar
// eran dos avisos a todo lo ancho por encima del nombre del paciente.
describe("«Pendiente en esta ficha»", () => {
  it("junta en una tarjeta la cláusula sin firmar y la ficha sin completar", () => {
    renderCard(pending, "alergias, medicación y antecedentes");
    const list = screen.getByRole("list", { name: "Pendiente en esta ficha" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(
      screen.getByRole("heading", { name: "Pendiente en esta ficha" }),
    ).toBeInTheDocument();
    expect(
      within(list).getByText("Lucía Martín aún no la ha firmado."),
    ).toBeInTheDocument();
    expect(
      within(list).getByText(
        "Faltan alergias, medicación y antecedentes. Se rellena todo de una vez.",
      ),
    ).toBeInTheDocument();
    // Ya no son avisos.
    expect(document.querySelector("[data-slot=notice]")).toBeNull();
  });

  it("la fila de la cláusula abre la firma con ese documento ya elegido", async () => {
    renderCard(pending, null);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Recogerla ahora$/ }));
    expect(screen.getByLabelText("Documento")).toHaveValue("n1");
  });

  it("la fila de la ficha lleva a completarla de una vez", () => {
    renderCard(signed, "alergias y medicación");
    expect(
      screen.getByRole("link", { name: /Completar primera ficha$/ }),
    ).toHaveAttribute("href", "/patients/p1/first-record");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("sin cláusula que firmar lo dice, pero no ofrece nada que pulsar", () => {
    renderCard({ ...pending, templates: [] }, null);
    expect(
      screen.getByText("Falta la cláusula de protección de datos"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sin nada pendiente no hay tarjeta", () => {
    const { container } = renderCard(signed, null);
    expect(container).toBeEmptyDOMElement();
  });
});
