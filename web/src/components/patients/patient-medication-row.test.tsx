import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { updateText } = vi.hoisted(() => ({
  updateText: vi.fn(async (..._args: unknown[]) => ({ success: true })),
}));
vi.mock("@/lib/actions/patients", () => ({
  updatePatientTextFieldAction: updateText,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

import { PatientMedicationRow } from "./patient-medication-row";

it("vacía ocupa una línea con «Añadir»; al guardar, el foco vuelve a su botón", async () => {
  render(<PatientMedicationRow patientId="p1" value={null} />);
  expect(screen.getByText("Sin registrar")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Añadir: Medicación actual" }),
  );
  const box = screen.getByRole("textbox", { name: "Medicación actual" });
  expect(box).toHaveFocus();
  fireEvent.change(box, { target: { value: "Omeprazol 20 mg" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(updateText).toHaveBeenCalled());
  const [id, field, , data] = updateText.mock.calls[0];
  expect([id, field]).toEqual(["p1", "currentMedications"]);
  expect((data as FormData).get("value")).toBe("Omeprazol 20 mg");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Añadir: Medicación actual" }),
    ).toHaveFocus(),
  );
});

it("con texto, lo enseña entero y ofrece «Editar»", () => {
  render(<PatientMedicationRow patientId="p1" value="Omeprazol 20 mg" />);
  expect(screen.getByText("Omeprazol 20 mg")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Editar: Medicación actual" }),
  ).toBeTruthy();
});
