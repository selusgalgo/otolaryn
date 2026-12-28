import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Radix mide la casilla dentro de un <form>; jsdom no trae ResizeObserver.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const { create, push } = vi.hoisted(() => ({
  create: vi.fn(),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/lib/actions/patients", () => ({ createPatientAction: create }));
vi.mock("@/components/ui/rich-text-editor", () => ({
  RichTextEditor: () => null,
}));
vi.mock("@/components/patients/possible-duplicate-warning", () => ({
  PossibleDuplicateWarning: () => null,
}));

import { CreatePatientDialog } from "./create-patient-dialog";

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Nuevo paciente", () => {
  beforeEach(() => {
    create.mockReset();
    push.mockReset();
    render(<CreatePatientDialog />);
    fireEvent.click(screen.getByRole("button", { name: "Nuevo paciente" }));
    fill("Nombre*", "Elena");
    fill("Apellidos*", "Soto");
    fill("Teléfono*", "600000000");
  });

  it("primero lo justo para darle cita; el resto, plegado", () => {
    const more = screen.getByText("Añadir más datos").closest("details")!;
    expect(more.open).toBe(false);
    const order = [
      ...screen.getByRole("dialog").querySelectorAll("input[id]"),
    ].map((input) => input.id);
    expect(order.slice(0, 4)).toEqual([
      "firstName",
      "lastName",
      "phone",
      "dateOfBirth",
    ]);
    for (const id of order.slice(0, 4))
      expect(more).not.toContainElement(document.getElementById(id));
    expect(more).toContainElement(
      screen.getByLabelText("Documento (DNI/NIE/pasaporte)"),
    );
    expect(more).toContainElement(
      screen.getByLabelText("Alergias medicamentosas"),
    );
  });

  it("un error en lo plegado lo despliega y lleva hasta él", async () => {
    create.mockResolvedValue({
      error: "Revisa los datos.",
      fieldErrors: { documentId: "La letra no corresponde." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear paciente" }));
    const field = screen.getByLabelText("Documento (DNI/NIE/pasaporte)");
    await waitFor(() => expect(field).toHaveFocus());
    expect(field.closest("details")!.open).toBe(true);
  });

  it("deja marcar «Sin alergias conocidas» y al crearlo abre su ficha", async () => {
    create.mockResolvedValue({ success: true, patientId: "p9" });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Sin alergias conocidas" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Crear paciente" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/patients/p9"));
    const formData = create.mock.lastCall!.at(-1) as FormData;
    expect(formData.get("noKnownAllergies")).toBe("on");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("si falla se queda abierto, con el error junto al botón", async () => {
    create.mockResolvedValue({ error: "No se pudo crear el paciente." });
    fireEvent.click(screen.getByRole("button", { name: "Crear paciente" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo crear el paciente.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("Nuevo paciente desde un buscador", () => {
  it("trae lo que se había escrito y lleva el cursor al dato que falta", async () => {
    create.mockReset();
    create.mockResolvedValue({ success: true, patientId: "p9" });
    render(
      <CreatePatientDialog
        triggerLabel="Crear paciente nuevo"
        prefill={{ firstName: "Elena", lastName: "Soto" }}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Crear paciente nuevo" }),
    );
    expect(screen.getByLabelText("Nombre*")).toHaveValue("Elena");
    expect(screen.getByLabelText("Apellidos*")).toHaveValue("Soto");
    // Sigue siendo un alta: el teléfono es obligatorio.
    const phone = screen.getByLabelText("Teléfono*");
    expect(phone).toBeRequired();
    await waitFor(() => expect(phone).toHaveFocus());
  });

  it("con un documento, se ve dónde ha quedado escrito", () => {
    render(<CreatePatientDialog prefill={{ documentId: "12345678Z" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Nuevo paciente" }));
    const field = screen.getByLabelText("Documento (DNI/NIE/pasaporte)");
    expect(field).toHaveValue("12345678Z");
    expect(field.closest("details")!.open).toBe(true);
  });
});
