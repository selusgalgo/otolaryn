import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AddButton } from "./add-button";

// Revisión de UI (bloque D4): en Configuración, «Añadir» aparecía de cuatro
// formas (botón, botón con «+», enlace con icono y texto con un «+» escrito).
describe("«Añadir …»", () => {
  it("es un botón con borde y un «+» decorativo; el nombre es solo el texto", () => {
    render(<AddButton>Añadir festivo local</AddButton>);
    const button = screen.getByRole("button", { name: "Añadir festivo local" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("en Configuración nadie lo escribe de otra forma", () => {
    const dir = join(__dirname, "../settings");
    const others = readdirSync(dir)
      .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
      .filter((f) =>
        /<(?:Button|button)\b(?:[^>]|=>)*>\s*(?:<\w+[^>]*\/>\s*)?(?:\+\s*)?Añadir/.test(
          readFileSync(join(dir, f), "utf8"),
        ),
      );
    expect(others).toEqual([]);
  });
});
