import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { save } = vi.hoisted(() => ({
  save: vi.fn<(...args: unknown[]) => Promise<{ items: [] }>>(() =>
    Promise.resolve({ items: [] }),
  ),
}));

vi.mock("@/lib/actions/antecedentes", () => ({
  updatePatientAntecedentesAction: save,
}));

import { PatientAntecedentesCard } from "./patient-antecedentes-card";
import type { AntecedenteType } from "@/lib/types";

const types: AntecedenteType[] = [
  {
    id: "t1",
    tenantId: "x",
    name: "Tabaco",
    category: "personal",
    active: true,
    displayOrder: 1,
  },
  {
    id: "t2",
    tenantId: "x",
    name: "HTA",
    category: "personal",
    active: true,
    displayOrder: 2,
  },
];

function renderCard() {
  render(
    <PatientAntecedentesCard
      patientId="p1"
      category="personal"
      title="Antecedentes personales"
      types={types}
      initialMarked={[]}
    />,
  );
}

// Fase 3 · punto 5: «Editar» en la cabecera de la tarjeta; al editar,
// «Guardar» y «Cancelar» van debajo del formulario, como en las demás
// tarjetas de la ficha, nunca donde estaba «Editar».
describe("PatientAntecedentesCard · posición de los botones", () => {
  beforeEach(() => save.mockClear());

  it("Guardar y Cancelar quedan debajo de la lista, no en la cabecera", () => {
    renderCard();
    const header = screen.getByText("Antecedentes personales").parentElement!;
    expect(header.textContent).toContain("Editar");

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));

    const guardar = screen.getByRole("button", { name: "Guardar" });
    const cancelar = screen.getByRole("button", { name: "Cancelar" });
    expect(header.contains(guardar)).toBe(false);
    expect(header.contains(cancelar)).toBe(false);
    // Debajo de la última fila de la lista, Guardar primero.
    const lastRow = screen.getByLabelText("HTA");
    expect(
      lastRow.compareDocumentPosition(guardar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      guardar.compareDocumentPosition(cancelar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("guarda lo marcado y vuelve a la lectura", async () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByLabelText("Tabaco"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]).toEqual([
      "p1",
      "personal",
      [{ antecedenteTypeId: "t1" }],
    ]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Editar" })).toBeTruthy(),
    );
  });
});
