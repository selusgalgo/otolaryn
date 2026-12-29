import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SecuritySection } from "./sections";

const api = vi.hoisted(() => ({ users: [] as unknown[] }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/settings/security",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({ getSessionToken: async () => "token" }));
vi.mock("@/lib/jwt", () => ({ decodeJwtClaims: () => ({ sub: "ana" }) }));
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error {},
  apiFetch: async (path: string) =>
    ({
      "/account/two-factor": {
        enabled: false,
        enabledAt: null,
        recoveryCodesLeft: 0,
        trustedDevices: 0,
      },
      "/users": api.users,
      "/settings/device-lock": { enabled: false, hasCredential: false },
    })[path],
}));

const user = (id: string, firstName: string, more = {}) => ({
  id,
  firstName,
  lastName: "Prueba",
  email: `${id}@clinica.test`,
  role: "admin",
  staffFunction: null,
  honorific: null,
  active: true,
  twoFactorEnabled: false,
  ...more,
});

beforeEach(() => {
  api.users = [
    user("ana", "Ana", { twoFactorEnabled: true }),
    user("luz", "Luz", { role: "recepcion" }),
    user("baja", "Baja", { active: false }),
  ];
});

describe("Configuración · Seguridad", () => {
  it("deja activar la propia verificación y dice quién falta del equipo", async () => {
    render(await SecuritySection());
    expect(screen.getByText("Tu verificación en dos pasos")).toBeVisible();
    expect(screen.getByRole("button", { name: "Activar" })).toBeEnabled();
    expect(
      screen.getByText("La tiene activada 1 de 2 personas."),
    ).toBeVisible();

    // Primero quien falta; los desactivados no salen.
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/Luz.*Sin activar/);
    expect(rows[1]).toHaveTextContent(/Ana.*\(tú\).*Activada/);
    expect(within(rows[1]).queryByText("Sin activar")).toBeNull();
    expect(screen.getByText("Dispositivos autorizados")).toBeVisible();
  });

  it("con una sola persona no enseña la lista del equipo", async () => {
    api.users = [user("ana", "Ana"), user("baja", "Baja", { active: false })];
    render(await SecuritySection());
    expect(screen.queryByText("Verificación del equipo")).toBeNull();
    expect(screen.getByRole("button", { name: "Activar" })).toBeEnabled();
  });
});
