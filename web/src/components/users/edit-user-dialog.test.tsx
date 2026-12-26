import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AppUser } from "@/lib/types";
import { EditUserDialog } from "./edit-user-dialog";

// Las casillas de radix miden su tamaño con él y jsdom no lo trae.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const admin = (staffFunction: AppUser["staffFunction"]) =>
  ({
    id: "u1",
    email: "ana@example.test",
    firstName: "Ana",
    lastName: "Pérez",
    role: "admin",
    staffFunction,
    honorific: "Dra.",
    active: true,
  }) as AppUser;

function renderDialog(staffFunction: AppUser["staffFunction"]) {
  const sent: (FormDataEntryValue | null)[] = [];
  render(
    <EditUserDialog
      user={admin(staffFunction)}
      updateAction={async (_prev, formData) => {
        sent.push(formData.get("staffFunction"));
        return { success: true };
      }}
      resetPasswordAction={vi.fn()}
      open
      onOpenChange={vi.fn()}
    />,
  );
  return sent;
}

const box = () => screen.getByRole("checkbox", { name: "Pasa consulta" });
const save = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
  });

// Al terminar de guardar, React vaciaba el formulario y la casilla volvía a
// su valor de partida: otro «Guardar cambios» borraba el permiso.
describe("«Pasa consulta» al guardar dos veces seguidas", () => {
  it("recién marcada, sigue marcada y se vuelve a enviar", async () => {
    const sent = renderDialog(null);
    fireEvent.click(box());
    await save();
    expect(box()).toBeChecked();
    expect(screen.getByLabelText("Tratamiento")).toHaveValue("Dra.");
    await save();
    expect(sent).toEqual(["profesional", "profesional"]);
  });

  it("recién desmarcada, no vuelve a marcarse sola", async () => {
    const sent = renderDialog("profesional");
    fireEvent.click(box());
    await save();
    expect(box()).not.toBeChecked();
    await save();
    expect(sent).toEqual(["", ""]);
  });
});
