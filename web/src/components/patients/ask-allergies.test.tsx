import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PatientFormState } from "@/lib/actions/patients";

const { setStatus, record } = vi.hoisted(() => ({
  setStatus: vi.fn<() => Promise<PatientFormState>>(),
  record: vi.fn<() => Promise<PatientFormState>>(),
}));
vi.mock("@/lib/actions/patients", () => ({
  setDrugAllergiesStatusAction: setStatus,
  recordDrugAllergiesAction: record,
}));

import { AskAllergies } from "./ask-allergies";

const notAsked = {
  drugAllergies: null,
  drugAllergiesStatus: "sin_preguntar",
  drugAllergiesReviewedAt: null,
} as const;

function box(allergies: Parameters<typeof AskAllergies>[0]["allergies"]) {
  return (
    <div data-allergies-box data-testid="box" tabIndex={-1}>
      <AskAllergies patientId="p1" allergies={allergies} />
    </div>
  );
}
const button = (name: string) => screen.getByRole("button", { name });
const field = () =>
  screen.getByRole("textbox", { name: "Alergias medicamentosas" });

beforeEach(() => {
  setStatus.mockReset().mockResolvedValue({ success: true });
  record.mockReset().mockResolvedValue({ success: true });
});

describe("AskAllergies", () => {
  it("marca «Sin alergias conocidas» y lleva el foco al recuadro", async () => {
    const { rerender } = render(box(notAsked));
    fireEvent.click(button("Sin alergias conocidas"));
    await waitFor(() =>
      expect(setStatus).toHaveBeenCalledWith("p1", "sin_alergias", {}),
    );
    await waitFor(() => expect(button("Sin alergias conocidas")).toBeEnabled());
    // Lo que trae la página al refrescarse.
    rerender(box({ ...notAsked, drugAllergiesStatus: "sin_alergias" }));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByTestId("box")).toHaveFocus();
  });

  it("anota la alergia escrita", async () => {
    render(box(notAsked));
    fireEvent.click(button("Anotar alergia"));
    expect(field()).toHaveFocus();
    fireEvent.change(field(), { target: { value: "Penicilina (urticaria)" } });
    fireEvent.click(button("Guardar alergia"));
    await waitFor(() =>
      expect(record).toHaveBeenCalledWith("p1", "Penicilina (urticaria)"),
    );
  });

  it("vacía no se guarda, y dice por qué junto al campo", () => {
    render(box(notAsked));
    fireEvent.click(button("Anotar alergia"));
    fireEvent.click(button("Guardar alergia"));
    expect(record).not.toHaveBeenCalled();
    expect(field()).toHaveAccessibleDescription("Escribe a qué tiene alergia.");
    expect(field()).toHaveFocus();
  });

  it("si no se guarda, conserva lo escrito", async () => {
    record.mockResolvedValue({ error: "En la ficha ya consta: «Látex»." });
    render(box(notAsked));
    fireEvent.click(button("Anotar alergia"));
    fireEvent.change(field(), { target: { value: "Penicilina" } });
    fireEvent.click(button("Guardar alergia"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Látex");
    expect(field()).toHaveValue("Penicilina");
  });

  it("no pinta nada si ya está contestado", () => {
    render(
      box({
        ...notAsked,
        drugAllergies: "Látex",
        drugAllergiesStatus: "registradas",
      }),
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
