import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DeviceLockForm } from "./device-lock-form";

const generate = vi.fn();
const revoke = vi.fn();
const update = vi.fn();
vi.mock("@/lib/actions/settings", () => ({
  generateDeviceCredentialAction: () => generate(),
  revokeDeviceCredentialAction: () => revoke(),
  updateDeviceLockAction: (enabled: boolean) => update(enabled),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("DeviceLockForm", () => {
  it("un doble clic en generar lanza una sola generación y muestra su enlace", async () => {
    generate.mockReset();
    generate.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                token: "TOKEN_UNICO",
                deviceLock: { enabled: true, hasCredential: true },
              }),
            20,
          ),
        ),
    );
    render(
      <DeviceLockForm
        initialDeviceLock={{ enabled: true, hasCredential: true }}
      />,
    );

    const button = screen.getByRole("button", {
      name: "Generar nueva credencial",
    });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() =>
      expect(
        screen.getByText(/device-auth\?t=TOKEN_UNICO/),
      ).toBeInTheDocument(),
    );
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("permite generar otra vez cuando la anterior ya terminó", async () => {
    generate.mockReset();
    generate
      .mockResolvedValueOnce({
        token: "PRIMERO",
        deviceLock: { enabled: true, hasCredential: true },
      })
      .mockResolvedValueOnce({
        token: "SEGUNDO",
        deviceLock: { enabled: true, hasCredential: true },
      });
    render(
      <DeviceLockForm
        initialDeviceLock={{ enabled: true, hasCredential: true }}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Generar nueva credencial" }),
    );
    await waitFor(() =>
      expect(screen.getByText(/t=PRIMERO/)).toBeInTheDocument(),
    );

    // El enlace aparece un instante antes de que el botón se reactive.
    const again = screen.getByRole("button", {
      name: "Generar nueva credencial",
    });
    await waitFor(() => expect(again).toBeEnabled());
    fireEvent.click(again);
    await waitFor(() =>
      expect(screen.getByText(/t=SEGUNDO/)).toBeInTheDocument(),
    );
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("marcar la casilla no guarda nada hasta pulsar Guardar, y Cancelar la deja como estaba", async () => {
    update.mockReset();
    update.mockResolvedValue({
      deviceLock: { enabled: true, hasCredential: true },
    });
    render(
      <DeviceLockForm
        initialDeviceLock={{ enabled: false, hasCredential: true }}
      />,
    );
    const box = screen.getByRole("checkbox", {
      name: /Restringir a dispositivos autorizados/,
    });

    fireEvent.click(box);
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(box).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();

    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(true));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull(),
    );
    expect(box).toBeChecked();
  });

  it("revocar la credencial pide confirmación", async () => {
    revoke.mockReset();
    revoke.mockResolvedValue({
      deviceLock: { enabled: true, hasCredential: false },
    });
    render(
      <DeviceLockForm
        initialDeviceLock={{ enabled: true, hasCredential: true }}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Revocar la credencial" }),
    );
    expect(revoke).not.toHaveBeenCalled();
    expect(
      screen.getByText(/ningún profesional podrá iniciar sesión/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revocar" }));
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
  });
});
