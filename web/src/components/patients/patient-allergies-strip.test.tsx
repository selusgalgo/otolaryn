import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { setStatus, updateText } = vi.hoisted(() => ({
  setStatus: vi.fn(async (..._args: unknown[]) => ({ success: true })),
  updateText: vi.fn(async (..._args: unknown[]) => ({ success: true })),
}));

vi.mock("@/lib/actions/patients", () => ({
  setDrugAllergiesStatusAction: setStatus,
  updatePatientTextFieldAction: updateText,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

import { PatientAllergiesStrip } from "./patient-allergies-strip";

// Fase 1 · alergias: en la ficha, sin texto, se distingue «Sin preguntar» de
// «Sin alergias conocidas» (con fecha) y se pasa de uno a otro con un botón.

function renderStrip(
  value: string | null,
  status: "sin_preguntar" | "sin_alergias" | "registradas",
  reviewedAt: string | null = null,
) {
  render(
    <PatientAllergiesStrip
      patientId="p1"
      value={value}
      status={status}
      reviewedAt={reviewedAt}
    />,
  );
  return screen.getByRole("region", { name: "Alergias medicamentosas" });
}

describe("PatientAllergiesStrip", () => {
  beforeEach(() => vi.clearAllMocks());

  it("«Sin preguntar» ofrece marcar «Sin alergias conocidas»", async () => {
    expect(renderStrip(null, "sin_preguntar").dataset.tone).toBe("unknown");
    expect(screen.getByText("Sin preguntar")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Sin alergias conocidas" }),
    );
    await waitFor(() => expect(setStatus).toHaveBeenCalled());
    expect(setStatus.mock.calls[0].slice(0, 2)).toEqual(["p1", "sin_alergias"]);
  });

  it("«Sin alergias conocidas» enseña la fecha y se puede deshacer", async () => {
    renderStrip(null, "sin_alergias", "2026-12-17T10:00:00Z");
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

  it("con alergias escritas sale en rojo y no ofrece «Sin alergias conocidas»", () => {
    const strip = renderStrip("Penicilina", "registradas");
    expect(strip.dataset.tone).toBe("alert");
    expect(screen.getByText("Penicilina")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Sin alergias conocidas" }),
    ).toBeNull();
  });

  it("queda fija arriba al bajar, menos mientras se edita", () => {
    const strip = renderStrip("Penicilina", "registradas");
    expect(strip).toHaveClass("sticky", "top-0");
    fireEvent.click(
      screen.getByRole("button", { name: "Editar las alergias" }),
    );
    expect(strip).not.toHaveClass("sticky");
  });

  it("se edita aquí mismo: el foco entra en el cuadro y vuelve al botón", async () => {
    renderStrip("Penicilina", "registradas");
    fireEvent.click(
      screen.getByRole("button", { name: "Editar las alergias" }),
    );
    const box = screen.getByRole("textbox", {
      name: "Alergias medicamentosas",
    });
    expect(box).toHaveValue("Penicilina");
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: "Penicilina y yodo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(updateText).toHaveBeenCalled());
    const [id, field, , data] = updateText.mock.calls[0];
    expect([id, field]).toEqual(["p1", "drugAllergies"]);
    expect((data as FormData).get("value")).toBe("Penicilina y yodo");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Editar las alergias" }),
      ).toHaveFocus(),
    );
  });
});
