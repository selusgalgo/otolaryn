import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./page";

const actions = vi.hoisted(() => ({ login: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/actions/auth", () => ({
  loginAction: actions.login,
  verifyTwoFactorAction: actions.verify,
}));

// Lo usa la casilla de Radix y jsdom no lo trae.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  actions.login.mockReset();
  actions.verify.mockReset();
  localStorage.clear();
});

async function submit() {
  const form = screen.getByRole("button", { name: "Entrar" }).closest("form")!;
  await act(async () => {
    fireEvent.submit(form);
  });
}

async function enterPassword() {
  fireEvent.change(screen.getByLabelText("Email o nombre de usuario"), {
    target: { value: "ana@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Contraseña"), {
    target: { value: "una-clave-larga" },
  });
  await submit();
}

describe("entrar", () => {
  it("sin doble factor solo pide la contraseña", async () => {
    actions.login.mockResolvedValue({ error: "Email/usuario incorrecto." });
    render(<LoginPage />);
    await enterPassword();
    expect(screen.getByText("Email/usuario incorrecto.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Código de 6 cifras")).toBeNull();
  });

  it("con doble factor pide el código y manda si hay que recordar el equipo", async () => {
    actions.login.mockResolvedValue({ twoFactorFor: "ana@example.test" });
    actions.verify.mockResolvedValue({ error: "El código no es correcto." });
    render(<LoginPage />);
    await enterPassword();

    const code = screen.getByLabelText("Código de 6 cifras");
    expect(code).toHaveFocus();
    expect(screen.queryByLabelText("Contraseña")).toBeNull();
    fireEvent.change(code, { target: { value: "123456" } });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Recordar este equipo 30 días" }),
    );
    await submit();
    const sent = actions.verify.mock.calls[0][1] as FormData;
    expect(sent.get("code")).toBe("123456");
    expect(sent.get("identifier")).toBe("ana@example.test");
    expect(sent.get("rememberDevice")).toBe("on");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "El código no es correcto.",
    );
  });

  it("sin el móvil se puede usar un código de recuperación", async () => {
    actions.login.mockResolvedValue({ twoFactorFor: "ana@example.test" });
    render(<LoginPage />);
    await enterPassword();
    fireEvent.click(screen.getByRole("button", { name: /No tengo el móvil/ }));
    expect(screen.getByLabelText("Código de recuperación")).toHaveFocus();
  });

  it("si ha pasado demasiado tiempo, vuelve a la contraseña", async () => {
    actions.login.mockResolvedValue({ twoFactorFor: "ana@example.test" });
    actions.verify.mockResolvedValue({
      error: "Ha pasado demasiado tiempo.",
      restart: true,
    });
    render(<LoginPage />);
    await enterPassword();
    fireEvent.change(screen.getByLabelText("Código de 6 cifras"), {
      target: { value: "123456" },
    });
    await submit();
    fireEvent.click(screen.getByRole("button", { name: "Volver a entrar" }));
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
  });
});
