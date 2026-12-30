import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ apiFetch, ApiError: class extends Error {} }));
vi.mock("@/lib/session", () => ({ getSessionToken: async () => "t" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createUserAction } from "./users";

const form = (honorific?: string) => {
  const data = new FormData();
  data.set("role", "profesional");
  if (honorific !== undefined) data.set("honorific", honorific);
  return data;
};
const body = () => apiFetch.mock.lastCall![1].body;

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockResolvedValue({});
});

describe("el tratamiento al crear un usuario", () => {
  it("«Sin tratamiento» se guarda vacío, y los demás tal cual", async () => {
    await createUserAction({}, form("none"));
    expect(body().honorific).toBe("");
    await createUserAction({}, form("Dra."));
    expect(body().honorific).toBe("Dra.");
  });

  it("sin elegir no se guarda: antes acababa en «Dr.»", async () => {
    expect(await createUserAction({}, form(""))).toEqual({
      error: "Elige el tratamiento.",
    });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("si no se pregunta (Recepción), no se envía", async () => {
    await createUserAction({}, form());
    expect(body()).not.toHaveProperty("honorific");
  });
});
