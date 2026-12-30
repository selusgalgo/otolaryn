import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UserForm } from "./user-form";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// Revisión de UX (bloque E5): «Nuevo usuario» ponía «Dr.» de antemano y no
// dejaba a nadie sin tratamiento.
describe("el tratamiento en «Nuevo usuario»", () => {
  const select = () => screen.getByLabelText("Tratamiento");

  it("empieza sin elegir, es obligatorio y ofrece «Sin tratamiento»", () => {
    render(<UserForm action={vi.fn()} submitLabel="Crear" />);
    expect(select()).toHaveValue("");
    expect(select()).toBeRequired();
    expect(
      within(select())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Elige el tratamiento",
      "Dr. (doctor)",
      "Dra. (doctora)",
      "Sin tratamiento",
    ]);
  });

  it("«Sin tratamiento» se envía como elegido, no como vacío", async () => {
    const sent: FormDataEntryValue[] = [];
    render(
      <UserForm
        action={async (_prev, formData) => {
          sent.push(formData.get("honorific") ?? "(no viene)");
          return { success: true };
        }}
        submitLabel="Crear"
      />,
    );
    fireEvent.change(select(), { target: { value: "none" } });
    await act(async () => {
      fireEvent.submit(select().closest("form")!);
    });
    expect(sent).toEqual(["none"]);
  });
});
