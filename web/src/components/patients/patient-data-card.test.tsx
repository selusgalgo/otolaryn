import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/patients", () => ({
  updatePatientAction: vi.fn(() => Promise.resolve({})),
}));
vi.mock("@/components/patients/holder-picker", () => ({
  HolderPicker: () => <div>Titular</div>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

import { PatientDataCard } from "./patient-data-card";
import { updatePatientAction } from "@/lib/actions/patients";
import type { Patient } from "@/lib/types";

const patient = {
  id: "p1",
  firstName: "Carmen",
  lastName: "Domínguez Reyes",
  documentId: null,
  dateOfBirth: "1980-05-01",
  phone: "+34600000000",
  drugAllergiesStatus: "sin_preguntar",
  creationSource: "manual",
} as unknown as Patient;

const EDIT = { name: "Editar los datos del paciente" };

// Fase 3 · punto 5: «Editar» en la cabecera de «Datos del paciente»; al
// editar, «Guardar cambios» y «Cancelar» van debajo de los campos, nunca
// donde estaba «Editar». El nombre, que la cabecera de la ficha solo
// enseña, se edita aquí.
describe("PatientDataCard", () => {
  it("Guardar y Cancelar van debajo de los campos, no en la cabecera", () => {
    render(<PatientDataCard patient={patient} />);
    const header = screen.getByText("Datos del paciente").parentElement!;
    fireEvent.click(screen.getByRole("button", EDIT));

    expect(screen.queryByRole("button", EDIT)).toBeNull();
    const guardar = screen.getByRole("button", { name: "Guardar cambios" });
    const cancelar = screen.getByRole("button", { name: "Cancelar" });
    expect(header.contains(guardar)).toBe(false);
    expect(
      guardar.compareDocumentPosition(cancelar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const lastField = screen.getByLabelText("Nº de seguro privado");
    expect(
      lastField.compareDocumentPosition(guardar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect((screen.getByLabelText("Nombre*") as HTMLInputElement).value).toBe(
      "Carmen",
    );
    expect(
      (screen.getByLabelText("Apellidos*") as HTMLInputElement).value,
    ).toBe("Domínguez Reyes");
  });

  it("Cancelar sin cambios vuelve a la lectura", () => {
    render(<PatientDataCard patient={patient} />);
    fireEvent.click(screen.getByRole("button", EDIT));
    expect(screen.getByLabelText("Nombre*")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", EDIT)).toHaveFocus();
    // Una ficha antigua se ve en el formato único de teléfono.
    expect(screen.getByText("+34 600 000 000")).toBeTruthy();
  });

  // Lo vacío salía campo a campo con una raya: diez líneas sin nada.
  it("solo enseña lo relleno, y «Completar» lleva al primer campo vacío", () => {
    render(<PatientDataCard patient={patient} />);
    expect(screen.queryByText("Dirección")).toBeNull();
    expect(screen.queryByText("—")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Completar 9 datos" }));
    // El primero del formulario, no el primero de la lista de lectura.
    expect(screen.getByLabelText("Documento (DNI/NIE)")).toHaveFocus();
  });

  it("si faltan el teléfono o el nacimiento, lo dice", () => {
    render(
      <PatientDataCard
        patient={{ ...patient, phone: null, dateOfBirth: null } as Patient}
      />,
    );
    expect(screen.getAllByText("Sin registrar")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Completar 11 datos" }));
    expect(screen.getByLabelText("Documento (DNI/NIE)")).toHaveFocus();
  });

  // Fase 4 · punto 9: el error de un campo se va al corregirlo.
  it("el error de un campo desaparece al corregirlo y vuelve si se deja igual", async () => {
    vi.mocked(updatePatientAction).mockResolvedValueOnce({
      fieldErrors: { phone: "El teléfono no es válido." },
    });
    render(<PatientDataCard patient={patient} />);
    fireEvent.click(screen.getByRole("button", EDIT));
    const phone = screen.getByLabelText("Teléfono*");
    fireEvent.change(phone, { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(
      await screen.findByText("El teléfono no es válido."),
    ).toBeInTheDocument();
    expect(phone).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(phone, { target: { value: "612345678" } });
    await waitFor(() =>
      expect(
        screen.queryByText("El teléfono no es válido."),
      ).not.toBeInTheDocument(),
    );
    expect(phone).toHaveAttribute("aria-invalid", "false");

    fireEvent.change(phone, { target: { value: "12" } });
    expect(
      await screen.findByText("El teléfono no es válido."),
    ).toBeInTheDocument();
  });
});
