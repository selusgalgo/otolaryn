import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { recordDrugAllergiesAction } from "./patients";

beforeEach(() => {
  apiFetch.mockReset();
});

describe("anotar una alergia desde la consulta", () => {
  it("la guarda si en la ficha no consta ninguna", async () => {
    apiFetch.mockResolvedValue({ drugAllergies: null });
    expect(await recordDrugAllergiesAction("p1", " Penicilina ")).toEqual({
      success: true,
    });
    expect(apiFetch).toHaveBeenLastCalledWith("/patients/p1", {
      method: "PATCH",
      body: { drugAllergies: "Penicilina" },
    });
  });

  // Guardar sustituye el texto entero.
  it("no pisa la que otra persona anotó mientras tanto", async () => {
    apiFetch.mockResolvedValue({ drugAllergies: "Látex" });
    const state = await recordDrugAllergiesAction("p1", "Penicilina");
    expect(state.error).toContain("«Látex»");
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});
