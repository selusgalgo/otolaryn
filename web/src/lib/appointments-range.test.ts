import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { fetchAllAppointments } from "./appointments-range";

// Simula GET /appointments: pageSize máximo 100, orden estable por índice.
function fakeAppointmentsApi(total: number) {
  const all = Array.from({ length: total }, (_, i) => ({
    id: `a${String(i).padStart(4, "0")}`,
  }));
  return (path: string) => {
    const params = new URL(path, "http://x").searchParams;
    const page = Number(params.get("page") ?? "1");
    const pageSize = Number(params.get("pageSize") ?? "20");
    return Promise.resolve({
      data: all.slice((page - 1) * pageSize, page * pageSize),
      total,
      page,
      pageSize,
    });
  };
}

function requestedPages(): number[] {
  return apiFetch.mock.calls.map(([path]) =>
    Number(new URL(path as string, "http://x").searchParams.get("page")),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("fetchAllAppointments", () => {
  it.each([
    [0, [1]],
    [100, [1]],
    [101, [1, 2]],
    [250, [1, 2, 3]],
  ])("con %i citas pide las páginas %j", async (total, pages) => {
    apiFetch.mockImplementation(fakeAppointmentsApi(total));

    const result = await fetchAllAppointments(
      "2026-12-01T00:00:00.000Z",
      "2026-12-31T23:59:59.999Z",
    );

    expect(requestedPages().sort()).toEqual(pages);
    expect(result).toHaveLength(total);
    expect(new Set(result.map((a) => a.id)).size).toBe(total);
    expect(result.map((a) => a.id)).toEqual(
      result
        .map((a) => a.id)
        .slice()
        .sort(),
    );
  });

  it("pide pageSize=100 y reenvía el rango y el profesional", async () => {
    apiFetch.mockImplementation(fakeAppointmentsApi(1));

    await fetchAllAppointments(
      "2026-12-01T00:00:00.000Z",
      "2026-12-31T23:59:59.999Z",
      "p1",
    );

    const params = new URL(apiFetch.mock.calls[0][0] as string, "http://x")
      .searchParams;
    expect(params.get("pageSize")).toBe("100");
    expect(params.get("from")).toBe("2026-12-01T00:00:00.000Z");
    expect(params.get("to")).toBe("2026-12-31T23:59:59.999Z");
    expect(params.get("practitionerId")).toBe("p1");
  });
});
