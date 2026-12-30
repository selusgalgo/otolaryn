import { fireEvent, screen } from "@testing-library/react";

// Para los tests: abre el menú «⋯» de una fila (por lo que nombra) y pulsa una
// opción por su nombre completo («Eliminar: Sanitas»).
export function openRowMenu(row: string | RegExp): void {
  const name = typeof row === "string" ? `Más acciones: ${row}` : row;
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });
}

export function chooseInRowMenu(
  row: string | RegExp,
  option: string | RegExp,
): void {
  openRowMenu(row);
  fireEvent.click(screen.getByRole("menuitem", { name: option }));
}
