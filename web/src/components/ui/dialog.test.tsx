import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "./dialog";

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Título</DialogTitle>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Revisión de UX (bloque A3): un diálogo que abría con el foco en un botón
// que cambia datos («Sin alergias conocidas», «Completada») los cambiaba con
// un Intro de más.
function TitleFirst({ initialFocus }: { initialFocus?: "title" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent initialFocus={initialFocus}>
          <DialogTitle>Título</DialogTitle>
          <button type="button">Cambia datos</button>
        </DialogContent>
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it('con initialFocus="title" el foco empieza en el título, no en el primer botón', async () => {
    render(<TitleFirst initialFocus="title" />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const title = await screen.findByRole("heading", { name: "Título" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(title).toHaveAttribute("tabindex", "-1");
  });

  it("sin initialFocus sigue empezando en el primer control", async () => {
    render(<TitleFirst />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const first = await screen.findByRole("button", { name: "Cambia datos" });
    await waitFor(() => expect(first).toHaveFocus());
  });

  it("sin DialogTrigger, al cerrar devuelve el foco a lo que lo abrió", async () => {
    render(<Page />);
    const opener = screen.getByRole("button", { name: "Abrir" });
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(opener).not.toHaveFocus());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
