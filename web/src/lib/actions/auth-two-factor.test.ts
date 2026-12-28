import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
const jar = new Map<string, { value: string; options?: object }>();

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (name: string, value: string, options?: object) =>
      jar.set(name, { value, options }),
    delete: (name: string) => jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { ApiError } from "@/lib/api";
import { loginAction, verifyTwoFactorAction } from "./auth";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}
const credentials = (identifier: string) =>
  form({ identifier, password: "una-clave-larga" });

beforeEach(() => {
  apiFetch.mockReset();
  jar.clear();
});

describe("entrar con doble factor", () => {
  it("la contraseña sola no guarda ninguna sesión", async () => {
    apiFetch.mockResolvedValueOnce({
      twoFactorRequired: true,
      challenge: "resguardo",
    });
    expect(await loginAction({}, credentials("ana"))).toEqual({
      twoFactorFor: "ana",
    });
    expect(jar.has("otolaryn_session")).toBe(false);
    expect(jar.get("otolaryn_two_factor")).toMatchObject({
      value: "resguardo",
      options: { httpOnly: true, path: "/login" },
    });
  });

  it("el código abre la sesión y el equipo se recuerda solo para esa persona", async () => {
    jar.set("otolaryn_two_factor", { value: "resguardo" });
    apiFetch
      .mockResolvedValueOnce({
        accessToken: "sesion",
        trustedDeviceToken: "equipo",
      })
      .mockResolvedValueOnce({ role: "recepcion" });
    await expect(
      verifyTwoFactorAction(
        {},
        form({ identifier: "ana", code: " 123 456 ", rememberDevice: "on" }),
      ),
    ).rejects.toThrow("redirect:");
    expect(apiFetch.mock.calls[0][1].body).toEqual({
      challenge: "resguardo",
      code: "123 456",
      rememberDevice: true,
    });
    expect(jar.get("otolaryn_session")?.value).toBe("sesion");

    apiFetch.mockReset();
    apiFetch.mockResolvedValue({ twoFactorRequired: true, challenge: "x" });
    await loginAction({}, credentials("Ana "));
    await loginAction({}, credentials("luis"));
    expect(apiFetch.mock.calls[0][1].body.trustedDeviceToken).toBe("equipo");
    expect(apiFetch.mock.calls[1][1].body).not.toHaveProperty(
      "trustedDeviceToken",
    );
  });

  it("si el resguardo ha caducado, pide otra vez la contraseña", async () => {
    apiFetch.mockRejectedValueOnce(
      new ApiError(401, "Ha pasado demasiado tiempo.", {
        code: "TWO_FACTOR_CHALLENGE_EXPIRED",
      }),
    );
    expect(
      await verifyTwoFactorAction({}, form({ identifier: "a", code: "1" })),
    ).toEqual({ error: "Ha pasado demasiado tiempo.", restart: true });
  });
});
