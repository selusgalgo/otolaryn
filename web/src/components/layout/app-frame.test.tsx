import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppFrame } from "./app-frame";

describe("marco de la aplicación", () => {
  it("es decorativo: no recoge clics, no se anuncia y no sale en el móvil", () => {
    const { container } = render(<AppFrame />);
    const frame = container.firstElementChild!;
    expect(frame).toHaveAttribute("aria-hidden", "true");
    expect(frame).toHaveClass("pointer-events-none", "hidden", "md:block");
    expect(frame).toHaveClass("print:hidden");
  });
});
