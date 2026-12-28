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
});
