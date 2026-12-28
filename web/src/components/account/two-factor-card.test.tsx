import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TwoFactorStatus } from "@/lib/types";
import { TwoFactorCard } from "./two-factor-card";

const actions = vi.hoisted(() => ({
  startTwoFactorAction: vi.fn(),
  enableTwoFactorAction: vi.fn(),
  renewRecoveryCodesAction: vi.fn(),
  disableTwoFactorAction: vi.fn(),
  forgetTrustedDevicesAction: vi.fn(),
}));
vi.mock("@/lib/actions/two-factor", () => actions);

const off: TwoFactorStatus = {
  enabled: false,
  enabledAt: null,
  recoveryCodesLeft: 0,
  trustedDevices: 0,
};
const on: TwoFactorStatus = {
  enabled: true,
  enabledAt: "2026-12-28T10:00:00.000Z",
  recoveryCodesLeft: 10,
  trustedDevices: 0,
};

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
});

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
async function fillAndSubmit(values: Record<string, string>, button: string) {
  for (const [label, value] of Object.entries(values))
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await act(async () => {
    fireEvent.submit(
      screen.getByRole("button", { name: button }).closest("form")!,
    );
  });
}

describe("verificación en dos pasos en Mi cuenta", () => {
  it("se activa con contraseña, QR y código, y enseña los códigos de recuperación", async () => {
    actions.startTwoFactorAction.mockResolvedValue({
      data: { secret: "ABCDEFGH", otpauthUri: "otpauth://totp/Mederi:ana" },
    });
    actions.enableTwoFactorAction
      .mockResolvedValueOnce({ error: "El código no es correcto." })
      .mockResolvedValueOnce({ data: ["AAAA-BBBB-CCCC", "DDDD-EEEE-FFFF"] });
    const { rerender } = render(<TwoFactorCard status={off} />);
    click("Activar");
    expect(screen.getByLabelText("Tu contraseña")).toHaveFocus();
    await fillAndSubmit({ "Tu contraseña": "clave" }, "Continuar");
    expect(actions.startTwoFactorAction).toHaveBeenCalledWith("clave");

    expect(screen.getByTitle(/Código QR/)).toBeInTheDocument();
    expect(screen.getByText("ABCD EFGH")).toBeInTheDocument();
    await fillAndSubmit({ "Código de 6 cifras": "000000" }, "Activar");
    expect(screen.getByRole("alert")).toHaveTextContent("no es correcto");
    await fillAndSubmit({ "Código de 6 cifras": "123456" }, "Activar");

    // La página se refresca al activarla: los códigos siguen a la vista.
    rerender(<TwoFactorCard status={on} />);
    expect(screen.getByText("AAAA-BBBB-CCCC")).toBeInTheDocument();
    click("Ya los he guardado");
    expect(screen.queryByText("AAAA-BBBB-CCCC")).toBeNull();
    expect(screen.getByText("Activada")).toBeInTheDocument();
  });

  it("desactivarla pide la contraseña y un código", async () => {
    actions.disableTwoFactorAction.mockResolvedValue({});
    render(<TwoFactorCard status={on} />);
    click("Desactivar");
    await fillAndSubmit(
      {
        "Tu contraseña": "clave",
        "Código del móvil o de recuperación": "123456",
      },
      "Desactivar",
    );
    expect(actions.disableTwoFactorAction).toHaveBeenCalledWith(
      "clave",
      "123456",
    );
    expect(screen.getByRole("status")).toHaveTextContent("desactivada");
  });

  it("avisa cuando quedan pocos códigos de recuperación", () => {
    render(<TwoFactorCard status={{ ...on, recoveryCodesLeft: 1 }} />);
    expect(
      screen.getByText("Te queda 1 código de recuperación"),
    ).toBeInTheDocument();
  });

  it("deja de recordar los equipos", async () => {
    actions.forgetTrustedDevicesAction.mockResolvedValue({});
    render(<TwoFactorCard status={{ ...on, trustedDevices: 2 }} />);
    await act(async () => click("Dejar de recordarlos"));
    expect(actions.forgetTrustedDevicesAction).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Se volverá a pedir el código",
    );
  });
});
