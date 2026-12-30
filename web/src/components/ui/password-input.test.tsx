import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PasswordInput } from "./password-input";

// Revisión de UX (bloque E4): la contraseña no decía su mínimo ni se podía ver.
describe("campo de contraseña", () => {
  const field = () => screen.getByLabelText("Clave");
  const renderField = (props: { isNew?: boolean; hint?: boolean } = {}) =>
    render(
      <>
        <label htmlFor="clave">Clave</label>
        <PasswordInput id="clave" name="clave" {...props} />
      </>,
    );

  it("el ojo la enseña y la vuelve a ocultar, sin enviar el formulario", () => {
    renderField();
    expect(field()).toHaveAttribute("type", "password");
    const eye = screen.getByRole("button", { name: "Mostrar contraseña" });
    expect(eye).toHaveAttribute("type", "button");
    fireEvent.click(eye);
    expect(field()).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(field()).toHaveAttribute("type", "password");
  });

  it("al elegir una nueva dice el mínimo y lo exige", () => {
    renderField({ isNew: true });
    expect(field()).toHaveAttribute("minlength", "8");
    expect(field()).toHaveAttribute("autocomplete", "new-password");
    expect(field()).toHaveAccessibleDescription("Al menos 8 caracteres.");
  });

  it("al escribir la que ya se tiene, no; y al confirmar no se repite", () => {
    const { unmount } = renderField();
    expect(field()).not.toHaveAttribute("minlength");
    unmount();
    renderField({ isNew: true, hint: false });
    expect(screen.queryByText("Al menos 8 caracteres.")).toBeNull();
    expect(field()).toHaveAttribute("minlength", "8");
  });
});
