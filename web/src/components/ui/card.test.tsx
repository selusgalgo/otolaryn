import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card, CardContent, CardHeader, CardTitle } from "./card";

const Icon = ({ className }: { className?: string }) => (
  <svg data-testid="icono" className={className} />
);

describe("tarjeta en dos capas", () => {
  it("el panel lleva el tono claro y el contenido va en un recuadro blanco", () => {
    render(
      <Card data-testid="tarjeta">
        <CardHeader>
          <CardTitle>Historia</CardTitle>
        </CardHeader>
        <CardContent data-testid="contenido">Sin consultas</CardContent>
      </Card>,
    );
    expect(screen.getByTestId("tarjeta")).toHaveClass("bg-panel");
    expect(screen.getByTestId("tarjeta")).not.toHaveClass("border");
    expect(screen.getByTestId("contenido")).toHaveClass("bg-card");
  });

  it("una lista o tabla entera sigue en una tarjeta blanca con borde", () => {
    render(<Card tone="plain" data-testid="tarjeta" />);
    expect(screen.getByTestId("tarjeta")).toHaveClass("bg-card", "border");
    expect(screen.getByTestId("tarjeta")).not.toHaveClass("bg-panel");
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
