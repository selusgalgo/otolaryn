import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnsavedChangesDialog } from "@/components/layout/unsaved-changes-dialog";
import {
  useUnsavedChangesWarning,
  whenDiscardConfirmed,
} from "./unsaved-changes";

function Page({ dirty, onLink }: { dirty: boolean; onLink: () => void }) {
  useUnsavedChangesWarning(dirty);
  return (
    <a
      href="/destino"
      onClick={(event) => {
        event.preventDefault();
        onLink();
      }}
    >
      Pacientes
    </a>
  );
}

function renderPage(dirty: boolean) {
  const onLink = vi.fn();
  const confirm = vi.spyOn(window, "confirm");
  render(
    <>
      <Page dirty={dirty} onLink={onLink} />
      <UnsavedChangesDialog />
    </>,
  );
  return { onLink, confirm };
}

afterEach(() => vi.restoreAllMocks());

describe("enlaces con cambios sin guardar", () => {
  it("sin cambios, el enlace navega sin preguntar", () => {
    const { onLink } = renderPage(false);
    fireEvent.click(screen.getByRole("link", { name: "Pacientes" }));
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("¿Salir sin guardar?")).not.toBeInTheDocument();
  });

  it("con cambios, pregunta en la app; «Seguir editando» se queda y «Salir sin guardar» navega", async () => {
    const { onLink, confirm } = renderPage(true);
    const link = screen.getByRole("link", { name: "Pacientes" });

    fireEvent.click(link);
    expect(await screen.findByText("¿Salir sin guardar?")).toBeInTheDocument();
    expect(onLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    await waitFor(() =>
      expect(screen.queryByText("¿Salir sin guardar?")).not.toBeInTheDocument(),
    );
    expect(onLink).not.toHaveBeenCalled();

    fireEvent.click(link);
    fireEvent.click(
      await screen.findByRole("button", { name: "Salir sin guardar" }),
    );
    await waitFor(() => expect(onLink).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("whenDiscardConfirmed", () => {
  it("sin el diálogo de la app montado, usa el del navegador", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const proceed = vi.fn();
    whenDiscardConfirmed(false, proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();

    whenDiscardConfirmed(true, proceed);
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});
