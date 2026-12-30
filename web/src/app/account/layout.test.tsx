import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Me } from "@/lib/types";
import AccountLayout from "./layout";

const user = vi.hoisted(() => ({ me: {} as Me }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => user.me }));
vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="clinica">{children}</div>
  ),
}));
vi.mock("@/components/layout/platform-shell", () => ({
  PlatformShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="plataforma">{children}</div>
  ),
}));

// Revisión de UI (bloque D2): «Mi cuenta» iba suelta, fuera del marco de la
// aplicación, con una barra propia y «Volver».
describe("el marco de «Mi cuenta»", () => {
  it.each([
    ["admin", "clinica"],
    ["profesional", "clinica"],
    ["recepcion", "clinica"],
    ["superadmin", "plataforma"],
  ] as const)("%s la ve dentro de: %s", async (role, frame) => {
    user.me = { role } as Me;
    render(await AccountLayout({ children: <p>contenido</p> }));
    expect(screen.getByTestId(frame)).toHaveTextContent("contenido");
  });
});
