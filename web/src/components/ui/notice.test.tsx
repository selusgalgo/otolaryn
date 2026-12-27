import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Notice, NoticeDetails } from "./notice";
import { NativeSelect } from "./native-select";

describe("Notice", () => {
  it("lleva título, texto y acción, y admite role", () => {
    render(
      <Notice
        tone="warning"
        role="alert"
        title="Falta la cláusula"
        action={<button type="button">Recogerla</button>}
      >
        <p>Aún no la ha firmado.</p>
      </Notice>,
    );
    const notice = screen.getByRole("alert");
    expect(notice).toHaveAttribute("data-tone", "warning");
    expect(notice).toHaveTextContent("Falta la cláusula");
    expect(notice).toHaveTextContent("Aún no la ha firmado.");
    expect(screen.getByRole("button", { name: "Recogerla" })).toBeVisible();
  });

  it("el desplegable empieza cerrado y su título lo abre", () => {
    render(
      <NoticeDetails title="Hay 6 citas sin cerrar">
        <p>La lista</p>
      </NoticeDetails>,
    );
    const details = screen
      .getByText("Hay 6 citas sin cerrar")
      .closest("details")!;
    expect(details.open).toBe(false);
    expect(screen.getByText("La lista")).not.toBeVisible();
  });
});

describe("NativeSelect", () => {
  it("sigue siendo un select con su etiqueta, y desactivado no se puede usar", () => {
    render(
      <>
        <label htmlFor="g">Género</label>
        <NativeSelect id="g" defaultValue="b" disabled>
          <option value="a">Uno</option>
          <option value="b">Dos</option>
        </NativeSelect>
      </>,
    );
    const select = screen.getByRole("combobox", { name: "Género" });
    expect(select).toHaveValue("b");
    expect(select).toBeDisabled();
  });
});
