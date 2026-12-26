import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { setStatus } = vi.hoisted(() => ({
  setStatus: vi.fn(async () => ({ success: true })),
}));

vi.mock("@/lib/actions/patients", () => ({
  setDrugAllergiesStatusAction: setStatus,
  updatePatientTextFieldAction: vi.fn(async () => ({ success: true })),
}));

import { PatientTextFieldCard } from "./patient-text-field-card";

// Fase 1 · alergias: en la ficha, sin texto, se distingue «Sin preguntar» de
// «Sin alergias conocidas» (con fecha) y se pasa de uno a otro con un botón.

function renderCard(
  value: string | null,
  status: "sin_preguntar" | "sin_alergias" | "registradas",
  reviewedAt: string | null = null,
) {
  render(
    <PatientTextFieldCard
      patientId="p1"
      field="drugAllergies"
      title="Alergias medicamentosas"
      value={value}
      emptyText="Sin alergias registradas."
      alert
      allergyStatus={{ status, reviewedAt }}
    />,
  );
}

describe("PatientTextFieldCard · alergias", () => {
  beforeEach(() => setStatus.mockClear());

  it("«Sin preguntar» ofrece marcar «Sin alergias conocidas»", async () => {
    renderCard(null, "sin_preguntar");
    expect(screen.getByText("Sin preguntar")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Sin alergias conocidas" }),
    );
    await waitFor(() => expect(setStatus).toHaveBeenCalled());
    expect(setStatus.mock.calls[0].slice(0, 2)).toEqual(["p1", "sin_alergias"]);
  });

  it("«Sin alergias conocidas» enseña la fecha y se puede deshacer", async () => {
    renderCard(null, "sin_alergias", "2026-12-17T10:00:00Z");
    expect(screen.getByText("Sin alergias conocidas")).toBeTruthy();
    expect(screen.getByText("Comprobado el 17/12/2026")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar como «Sin preguntar»" }),
    );
    await waitFor(() => expect(setStatus).toHaveBeenCalled());
    expect(setStatus.mock.calls[0].slice(0, 2)).toEqual([
      "p1",
      "sin_preguntar",
    ]);
  });

  it("al editar, el cuadro de texto dice de qué es", () => {
    renderCard("Penicilina", "registradas");
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(
      screen.getByRole("textbox", { name: "Alergias medicamentosas" }),
    ).toHaveValue("Penicilina");
  });

  it("con alergias escritas no ofrece «Sin alergias conocidas»", () => {
    renderCard("Penicilina", "registradas");
    expect(screen.getByText("Penicilina")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Sin alergias conocidas" }),
    ).toBeNull();
  });
});
