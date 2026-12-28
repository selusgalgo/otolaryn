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

import { PatientAntecedentesRow } from "./patient-antecedentes-row";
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

function renderRow() {
  render(
    <PatientAntecedentesRow
      patientId="p1"
      category="personal"
      title="Antecedentes personales"
      types={types}
      initialMarked={[]}
    />,
  );
}

const ADD = { name: "Añadir: Antecedentes personales" };

// Fase 3 · punto 5: al editar, «Guardar» y «Cancelar» van debajo de la lista,
// nunca donde estaba «Editar».
describe("PatientAntecedentesRow · posición de los botones", () => {
  beforeEach(() => save.mockClear());

  it("Guardar y Cancelar quedan debajo de la lista", () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", ADD));

    expect(screen.queryByRole("button", ADD)).toBeNull();
    const guardar = screen.getByRole("button", { name: "Guardar" });
    const cancelar = screen.getByRole("button", { name: "Cancelar" });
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
    renderRow();
    expect(screen.getByText("Sin registrar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", ADD));
    expect(screen.getByLabelText("Tabaco")).toHaveFocus();
    fireEvent.click(screen.getByLabelText("Tabaco"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]).toEqual([
      "p1",
      "personal",
      [{ antecedenteTypeId: "t1" }],
    ]);
    expect(
      await screen.findByRole("button", {
        name: "Editar: Antecedentes personales",
      }),
    ).toHaveFocus();
  });
});
