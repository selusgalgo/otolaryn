import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { ApiError } from "@/lib/api";
import { searchPatientsAction } from "./patients";

const found = [
  { id: "1", insuranceEntityId: "i1" },
  { id: "2", insuranceEntityId: "i2" },
  { id: "3", insuranceEntityId: null },
];

function respond({
  patients = () => Promise.resolve({ data: found }),
  insurers = () =>
    Promise.resolve([
      { id: "i1", name: "Aseguradora Uno", active: true },
      { id: "i2", name: "Aseguradora Dos", active: false },
    ]),
}: {
  patients?: () => Promise<unknown>;
  insurers?: () => Promise<unknown>;
} = {}) {
  apiFetch.mockImplementation((path: string) =>
    path.startsWith("/patients?") ? patients() : insurers(),
  );
}

beforeEach(() => {
  apiFetch.mockReset();
});

describe("searchPatientsAction", () => {
  it("cada paciente lleva el nombre de su aseguradora, aunque esté desactivada", async () => {
    respond();
    const result = await searchPatientsAction(" ana ");
    expect(apiFetch).toHaveBeenCalledWith("/patients?search=ana&pageSize=10");
    expect(result.map((p) => p.insuranceName)).toEqual([
      "Aseguradora Uno",
      "Aseguradora Dos",
      null,
    ]);
  });

  it("si fallan las aseguradoras busca igual y no dice que falte la de nadie", async () => {
    respond({ insurers: () => Promise.reject(new ApiError(500, "fallo")) });
    const result = await searchPatientsAction("ana");
    expect(result.map((p) => p.id)).toEqual(["1", "2", "3"]);
    expect(result.map((p) => p.insuranceName)).toEqual([
      undefined,
      undefined,
      null,
    ]);
  });

  it("si falla la búsqueda, el error llega al buscador", async () => {
    respond({ patients: () => Promise.reject(new ApiError(500, "fallo")) });
    await expect(searchPatientsAction("ana")).rejects.toThrow("fallo");
  });

  it("sin texto no pide nada", async () => {
    expect(await searchPatientsAction("  ")).toEqual([]);
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
