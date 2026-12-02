import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/session", () => ({ clearSessionToken: vi.fn() }));

import { GET } from "./route";

// En producción el Route Handler recibe request.url con el host interno del
// proceso Node; la redirección no puede heredarlo.
describe("/session/expired", () => {
  it("redirige a /login con un Location relativo, nunca al host interno", async () => {
    const res = await GET(
      new NextRequest(
        "http://localhost:3001/session/expired?reason=DEVICE_LOCKED&redirect=%2Fpatients%2F1",
      ),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "/login?reason=DEVICE_LOCKED&redirect=%2Fpatients%2F1",
    );
  });

  it("descarta motivos desconocidos y destinos externos", async () => {
    const res = await GET(
      new NextRequest(
        "http://localhost:3001/session/expired?reason=x&redirect=https%3A%2F%2Fevil.example",
      ),
    );
    expect(res.headers.get("location")).toBe("/login");
  });
});
