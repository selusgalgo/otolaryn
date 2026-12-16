import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchableSelect, type SearchableOption } from "./searchable-select";

const OPTIONS: SearchableOption[] = [
  { id: "a", label: "Adeslas" },
  { id: "m", label: "Mapfre Salud" },
  { id: "s", label: "Sanitas" },
  { id: "x", label: "Asociación Médica" },
];

function Harness({
  options = OPTIONS,
  initial = "",
  onSubmit = vi.fn(),
}: {
  options?: SearchableOption[] | null;
  initial?: string;
  onSubmit?: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor="insurer">Aseguradora</label>
      <SearchableSelect
        id="insurer"
        name="insurer"
        value={value}
        onChange={setValue}
        options={options}
        emptyLabel="Sin especificar"
      />
    </form>
  );
}

const field = () => screen.getByRole("combobox", { name: "Aseguradora" });
const sent = () =>
  document.querySelector<HTMLInputElement>('input[name="insurer"]')?.value;
const shown = () =>
  screen.queryAllByRole("option").map((option) => option.textContent);

describe("SearchableSelect", () => {
  it("filtra al escribir, sin tildes ni mayúsculas, y elige con un clic", () => {
    render(<Harness />);
    fireEvent.focus(field());
    expect(shown()).toEqual([
      "Sin especificar",
      "Adeslas",
      "Mapfre Salud",
      "Sanitas",
      "Asociación Médica",
    ]);

    fireEvent.change(field(), { target: { value: "MEDICA" } });
    expect(shown()).toEqual(["Asociación Médica"]);
    fireEvent.click(screen.getByRole("option", { name: "Asociación Médica" }));

    expect(sent()).toBe("x");
    expect(field()).toHaveValue("Asociación Médica");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("se maneja con las flechas, e Intro elige sin enviar el formulario", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "sa" } });
    expect(shown()).toEqual(["Mapfre Salud", "Sanitas"]);

    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "Sanitas" }).id).toBe(
      field().getAttribute("aria-activedescendant"),
    );
    fireEvent.keyDown(field(), { key: "Enter" });

    expect(sent()).toBe("s");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("«Sin especificar» deja el campo vacío", () => {
    render(<Harness initial="m" />);
    expect(field()).toHaveValue("Mapfre Salud");
    fireEvent.focus(field());
    fireEvent.click(screen.getByRole("option", { name: "Sin especificar" }));
    expect(sent()).toBe("");
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("placeholder", "Sin especificar");
  });

  it("dice cuándo no hay ninguna y cuándo aún se están cargando", () => {
    const { rerender } = render(<Harness options={null} />);
    fireEvent.focus(field());
    expect(screen.getByText("Cargando...")).toBeInTheDocument();

    rerender(<Harness />);
    fireEvent.change(field(), { target: { value: "zzz" } });
    expect(
      screen.getByText("No hay ninguna con ese nombre"),
    ).toBeInTheDocument();
    expect(shown()).toEqual([]);
  });

  it("al salir sin elegir conserva la que había", () => {
    render(<Harness initial="a" />);
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "sani" } });
    fireEvent.blur(field());
    expect(sent()).toBe("a");
    expect(field()).toHaveValue("Adeslas");
  });

  it("Esc cierra la lista sin llegar al diálogo que la contiene", () => {
    // Así escucha Radix Dialog el Esc para cerrarse.
    const dialogEscape = vi.fn();
    document.addEventListener("keydown", dialogEscape, true);
    try {
      render(<Harness />);
      fireEvent.focus(field());
      fireEvent.keyDown(field(), { key: "Escape" });
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(dialogEscape).not.toHaveBeenCalled();

      // Con la lista ya cerrada, Esc vuelve a ser del diálogo.
      fireEvent.keyDown(field(), { key: "Escape" });
      expect(dialogEscape).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", dialogEscape, true);
    }
  });
});
