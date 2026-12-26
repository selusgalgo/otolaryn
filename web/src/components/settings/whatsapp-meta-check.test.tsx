import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsappMetaActivate, WhatsappMetaCheck } from "./whatsapp-meta-check";

const { check, activate } = vi.hoisted(() => ({
  check: vi.fn(),
  activate: vi.fn(),
}));
vi.mock("@/lib/actions/settings", () => ({
  checkWhatsappConnection: check,
  activateWhatsappConnection: activate,
}));
afterEach(() => vi.clearAllMocks());

describe("comprobar la conexión", () => {
  it("antes de conectar y activar la cuenta no deja comprobar", () => {
    render(<WhatsappMetaCheck connection={{ status: "pending" }} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/cuando la cuenta esté conectada/)).toBeVisible();
  });

  it("con la cuenta activa comprueba sin activar nada y dice el resultado", async () => {
    check.mockResolvedValueOnce({ connection: { status: "ready" } });
    render(<WhatsappMetaCheck connection={{ status: "ready" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Comprobar ahora" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Todo en orden",
    );
    expect(activate).not.toHaveBeenCalled();
  });

  it("si Meta da un problema lo anuncia y deja volver a comprobar", async () => {
    check.mockResolvedValueOnce({
      connection: { status: "ready", lastCheckError: "Vuelve a conectarla." },
    });
    render(<WhatsappMetaCheck connection={{ status: "ready" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Comprobar ahora" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Vuelve a conectarla.",
    );
    expect(
      screen.getByRole("button", { name: "Comprobar ahora" }),
    ).toBeEnabled();
  });

  it("activar una cuenta vinculada es un botón aparte, y su error se queda a la vista", async () => {
    activate.mockResolvedValueOnce({
      error: "El canal de WhatsApp aún no está habilitado en el servidor",
    });
    render(<WhatsappMetaActivate />);
    fireEvent.click(
      screen.getByRole("button", { name: "Activar la conexión" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "aún no está habilitado",
    );
    expect(check).not.toHaveBeenCalled();
  });
});
