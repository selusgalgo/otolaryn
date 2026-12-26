import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { ApiError } from "@/lib/api";
import { createPatientAction } from "./patients";

const fail = (message: string) => {
  apiFetch.mockImplementation(() => Promise.reject(new ApiError(400, message)));
  return createPatientAction({}, new FormData());
};

beforeEach(() => {
  apiFetch.mockReset();
});

// La API rechaza un teléfono a medias: el error va junto a su campo, cada
// teléfono en el suyo.
describe("teléfono incompleto al dar de alta a un paciente", () => {
  it("señala el teléfono", async () => {
    const state = await fail("El teléfono está incompleto: revisa las cifras");
    expect(Object.keys(state.fieldErrors ?? {})).toEqual(["phone"]);
  });

  it("señala el teléfono 2", async () => {
    const state = await fail(
      "El teléfono 2 está incompleto: revisa las cifras",
    );
    expect(Object.keys(state.fieldErrors ?? {})).toEqual(["phone2"]);
  });
});
