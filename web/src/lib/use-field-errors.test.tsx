import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { afterEach, describe, expect, it } from "vitest";
import { useFieldErrors } from "@/lib/use-field-errors";

const ERRORS = { search: "Escribe algo para buscar." };

function Harness() {
  const formRef = useRef<HTMLFormElement>(null);
  const [query, setQuery] = useState("");
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const errors = useFieldErrors(formRef, undefined, clientErrors);
  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        setClientErrors(ERRORS);
      }}
    >
      <label htmlFor="search">Buscar</label>
      <input
        id="search"
        name="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {errors.search && <p role="alert">{errors.search}</p>}
      <button type="submit">Guardar</button>
    </form>
  );
}

// En el navegador, entre un oyente del evento y el siguiente se vacían las
// microtareas y React pinta ahí lo que tenga pendiente; jsdom no lo hace, así
// que se fuerza con flushSync desde un oyente posterior al del hook.
function paintBetweenListeners() {
  flushSync(() => {});
}

afterEach(() => {
  document.removeEventListener("input", paintBetweenListeners, true);
});

describe("useFieldErrors", () => {
  it("con un error a la vista, la primera tecla en un campo controlado no se pierde", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByRole("alert")).toHaveTextContent(ERRORS.search);

    document.addEventListener("input", paintBetweenListeners, true);
    await user.type(screen.getByLabelText("Buscar"), "mar");

    expect(screen.getByLabelText("Buscar")).toHaveValue("mar");
  });

  it("el error se quita al corregir el campo y vuelve si se deja como estaba", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    await user.type(screen.getByLabelText("Buscar"), "m");
    await expect
      .poll(() => screen.queryByRole("alert"))
      .not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Buscar"));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.search);
  });
});
