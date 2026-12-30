import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./switch";

describe("interruptor", () => {
  it("es una casilla normal: se marca, avisa y viaja en el formulario", () => {
    const onChange = vi.fn();
    const { container } = render(
      <form>
        <label htmlFor="avisos">Avisar a recepción</label>
        <Switch id="avisos" name="avisos" onChange={onChange} />
      </form>,
    );
    const box = screen.getByRole("checkbox", { name: "Avisar a recepción" });
    expect(new FormData(container.querySelector("form")!).has("avisos")).toBe(
      false,
    );
    fireEvent.click(box);
    expect(box).toBeChecked();
    expect(onChange).toHaveBeenCalledOnce();
    expect(new FormData(container.querySelector("form")!).get("avisos")).toBe(
      "on",
    );
  });

  it("desactivado llega desactivado a la casilla", () => {
    render(<Switch aria-label="Bloqueado" disabled />);
    expect(screen.getByRole("checkbox", { name: "Bloqueado" })).toBeDisabled();
  });
});
