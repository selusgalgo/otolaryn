import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card, CardTitle } from "./card";

const Icon = ({ className }: { className?: string }) => (
  <svg data-testid="icono" className={className} />
);

describe("tarjeta", () => {
  it("es blanca con borde, para destacar sobre el fondo gris de la página", () => {
    render(<Card data-testid="tarjeta" />);
    expect(screen.getByTestId("tarjeta")).toHaveClass("bg-card", "border");
  });

  it("el icono del bloque es decorativo y no cambia el nombre del título", () => {
    render(
      <CardTitle icon={Icon} accent="teal">
        <h2>Datos clínicos</h2>
      </CardTitle>,
    );
    expect(
      screen.getByRole("heading", { name: "Datos clínicos" }),
    ).toBeVisible();
    const mark = screen.getByTestId("icono").parentElement!;
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-accent", "teal");
  });

  it("sin icono, el título queda como estaba", () => {
    render(<CardTitle data-testid="titulo">Festivos</CardTitle>);
    expect(screen.getByTestId("titulo")).not.toHaveClass("flex");
  });
});
