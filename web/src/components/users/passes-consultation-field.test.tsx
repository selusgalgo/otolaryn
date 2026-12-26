import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PassesConsultationField } from "./passes-consultation-field";

// jsdom no lo trae y las casillas de radix miden su tamaño con él (igual que
// en practitioner-schedules.test.tsx).
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// Fase 1 · autoría: «Pasa consulta» siempre en Profesional, opcional en
// Administrador y nunca en Recepción. El valor real lo vuelve a comprobar la
// API (staff_function solo se admite en administradores).
function renderField(role: string, staffFunction = "", initial?: string) {
  const onChange = vi.fn();
  const { container } = render(
    <form>
      <PassesConsultationField
        id="pc"
        role={role}
        staffFunction={staffFunction}
        initialStaffFunction={initial}
        onChange={onChange}
      />
    </form>,
  );
  const hidden = container.querySelector(
    'input[name="staffFunction"]',
  ) as HTMLInputElement;
  return { onChange, hidden, box: screen.getByRole("checkbox") };
}

describe("PassesConsultationField", () => {
  it("Profesional: marcada y sin poder quitarla", () => {
    const { box, hidden } = renderField("profesional");
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    expect(hidden.value).toBe("");
  });

  it("Recepción: nunca disponible", () => {
    const { box } = renderField("recepcion");
    expect(box).not.toBeChecked();
    expect(box).toBeDisabled();
    expect(screen.getByText("No disponible para Recepción.")).toBeVisible();
  });

  it("Administrador: se activa y se desactiva", () => {
    const off = renderField("admin", "");
    expect(off.box).not.toBeChecked();
    expect(off.box).toBeEnabled();
    fireEvent.click(off.box);
    expect(off.onChange).toHaveBeenCalledWith("profesional");
  });

  it("Administrador que pasa consulta: el campo envía 'profesional'", () => {
    const { box, hidden, onChange } = renderField("admin", "profesional");
    expect(box).toBeChecked();
    expect(hidden.value).toBe("profesional");
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("conserva la función antigua «Recepción» de un administrador al desmarcar", () => {
    const { box, onChange } = renderField("admin", "profesional", "recepcion");
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith("recepcion");
  });
});
