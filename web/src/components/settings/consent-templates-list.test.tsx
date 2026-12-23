import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ConsentTemplate } from "@/lib/types";
import { ConsentTemplatesList } from "./consent-templates-list";

vi.mock("@/lib/actions/consents", () => ({
  saveConsentTemplateAction: vi.fn(() => Promise.resolve({ success: true })),
  archiveConsentTemplateAction: vi.fn(() => Promise.resolve({})),
}));

const notice: ConsentTemplate = {
  id: "n1",
  kind: "informativa",
  title: "Protección de datos",
  body: "Texto de la cláusula.",
  version: 2,
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const openNew = () =>
  fireEvent.click(screen.getByRole("button", { name: "Añadir texto" }));

describe("textos para firmar en Configuración", () => {
  it("sin cláusula informativa, el texto nuevo es la cláusula y no hay aviso de duplicado", () => {
    render(<ConsentTemplatesList templates={[]} />);
    openNew();
    expect(screen.getByLabelText("Tipo")).toHaveValue("informativa");
    expect(screen.queryByText(/ya tiene una cláusula informativa/)).toBeNull();
  });

  it("si ya hay una, propone otro tipo y, si se elige cláusula, avisa de que es mejor editarla", () => {
    render(<ConsentTemplatesList templates={[notice]} />);
    openNew();
    const kind = screen.getByLabelText("Tipo");
    expect(kind).toHaveValue("comunicaciones");
    expect(screen.queryByText(/ya tiene una cláusula informativa/)).toBeNull();

    fireEvent.change(kind, { target: { value: "informativa" } });
    expect(
      screen.getByText(
        /ya tiene una cláusula informativa \(«Protección de datos»\)/,
      ),
    ).toHaveTextContent("Si ha cambiado, mejor edítala");
  });
});
