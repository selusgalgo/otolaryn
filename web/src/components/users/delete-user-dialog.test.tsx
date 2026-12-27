import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppUser } from "@/lib/types";
import { DeleteUserDialog } from "./delete-user-dialog";

const impact = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/users", () => ({ getUserDeletionImpactAction: impact }));

const user = {
  id: "u1",
  firstName: "Ana",
  lastName: "Pérez",
  role: "profesional",
  honorific: "Dra.",
} as AppUser;

function renderDialog(
  deleteAction: () => Promise<{ error?: string }> = async () => ({}),
) {
  const onOpenChange = vi.fn();
  render(
    <DeleteUserDialog
      user={user}
      deleteAction={deleteAction}
      open
      onOpenChange={onOpenChange}
    />,
  );
  return onOpenChange;
}
const confirm = () => screen.getByRole("button", { name: "Eliminar usuario" });

beforeEach(() => {
  impact.mockReset();
});

describe("Eliminar un usuario", () => {
  it("avisa de los borradores que se perderían, y hasta saberlo no deja confirmar", async () => {
    impact.mockResolvedValue({ drafts: 2, attachments: 1 });
    renderDialog();
    expect(confirm()).toBeDisabled();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Se borrarán también 2 borradores de consulta que escribió, con 1 archivo adjunto.",
    );
    expect(confirm()).toBeEnabled();
  });

  it("sin borradores no avisa de nada", async () => {
    impact.mockResolvedValue({ drafts: 0, attachments: 0 });
    renderDialog();
    await waitFor(() => expect(confirm()).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("si no se puede comprobar, lo dice", async () => {
    impact.mockResolvedValue(null);
    renderDialog();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se ha podido comprobar si tiene borradores",
    );
  });

  it("si el servidor no lo permite, enseña por qué y sigue abierto", async () => {
    impact.mockResolvedValue({ drafts: 0, attachments: 0 });
    const onOpenChange = renderDialog(async () => ({
      error: "Desactiva su cuenta",
    }));
    await waitFor(() => expect(confirm()).toBeEnabled());
    fireEvent.click(confirm());
    expect(await screen.findByText("Desactiva su cuenta")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
