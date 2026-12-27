import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScrollX } from "./scroll-x";

// jsdom no calcula anchos: se simulan los de la caja y su contenido.
function sizes(client: number, content: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(client);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(
    content,
  );
}
afterEach(() => vi.restoreAllMocks());

const setup = () =>
  render(
    <ScrollX label="Semana por horas">
      <p>contenido</p>
    </ScrollX>,
  );

describe("ScrollX", () => {
  it("si todo cabe, no hay sombra ni parada de tabulador", () => {
    sizes(400, 400);
    const { container } = setup();
    expect(container.querySelector("[data-more]")).toBeNull();
    expect(
      screen.queryByRole("group", { name: "Semana por horas" }),
    ).not.toBeInTheDocument();
  });

  it("si desborda, lo dice y se llega con el teclado", () => {
    sizes(400, 900);
    const { container } = setup();
    const box = screen.getByRole("group", { name: "Semana por horas" });
    expect(box).toHaveAttribute("tabindex", "0");
    expect(container.querySelector("[data-more=right]")).not.toBeNull();
    expect(container.querySelector("[data-more=left]")).toBeNull();

    act(() => {
      box.scrollLeft = 500;
      fireEvent.scroll(box);
    });
    expect(container.querySelector("[data-more=right]")).toBeNull();
    expect(container.querySelector("[data-more=left]")).not.toBeNull();
  });
});
