import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import {
  leaveSetupAction,
  saveConsultationStepAction,
  saveHoursStepAction,
  saveProposedTypesAction,
  saveTeamStepAction,
} from "./setup-assistant";

const { apiFetch, me, redirect } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  me: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: me }));
vi.mock("@/lib/session", () => ({ getSessionToken: async () => "token" }));
vi.mock("@/lib/jwt", () => ({ decodeJwtClaims: () => ({ sub: "yo" }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiFetch,
}));

const ASSISTANT = "/settings/setup-status/assistant";
const calls = (method: string) =>
  apiFetch.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([path, init]) => [path, init.body]);

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockResolvedValue({});
  redirect.mockReset();
  me.mockResolvedValue({ role: "admin", staffFunction: null });
});

describe("guardar cada paso", () => {
  it("«Solo yo» exige el tratamiento, activa la consulta y apunta el paso", async () => {
    expect((await saveTeamStepAction("solo", null)).error).toMatch(
      /tratamiento/,
    );
    expect(apiFetch).not.toHaveBeenCalled();

    expect(await saveTeamStepAction("solo", "Dra.")).toEqual({ success: true });
    expect(calls("PATCH")).toEqual([
      ["/users/yo", { staffFunction: "profesional", honorific: "Dra." }],
      [ASSISTANT, { confirmedStep: "team" }],
    ]);
  });

  it("no toca al administrador si ya estaba como dice, y lo quita si dice que no", async () => {
    await saveTeamStepAction("others", null);
    expect(calls("PATCH")).toEqual([[ASSISTANT, { confirmedStep: "team" }]]);

    apiFetch.mockClear();
    me.mockResolvedValue({ role: "admin", staffFunction: "profesional" });
    await saveTeamStepAction("others", null);
    expect(calls("PATCH")[0]).toEqual(["/users/yo", { staffFunction: "" }]);
  });

  it("no apunta el paso si no se pudo guardar", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(403, "Sin permiso", null));
    expect(await saveTeamStepAction("solo", "Dr.")).toEqual({
      error: "Sin permiso",
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it("solo recarga los festivos si cambia la comunidad", async () => {
    apiFetch.mockResolvedValue({ region: "MD" });
    const data = new FormData();
    data.set("region", "MD");
    await saveHoursStepAction({}, data);
    expect(calls("PUT")).toEqual([]);

    data.set("region", "AN");
    await saveHoursStepAction({}, data);
    expect(calls("PUT")).toEqual([
      ["/settings/holidays/region", { region: "AN" }],
    ]);
  });

  it("al repetir los tipos de cita no duplica los que ya se crearon", async () => {
    apiFetch.mockResolvedValueOnce([{ id: "1", name: "Primera Visita" }]);
    const result = await saveProposedTypesAction([
      { name: "Primera visita", durationMinutes: 30 },
      { name: " Revisión ", durationMinutes: 15 },
    ]);
    expect(result).toEqual({ success: true });
    expect(calls("POST")).toEqual([
      [
        "/settings/appointment-types",
        {
          name: "Revisión",
          durationMinutes: 15,
          practitionerIds: [],
          whatsapp: false,
        },
      ],
    ]);
  });

  it("los tipos de cita sin nombre o sin duración válida no se guardan", async () => {
    for (const proposed of [
      [],
      [{ name: " ", durationMinutes: 30 }],
      [{ name: "Revisión", durationMinutes: 0 }],
    ]) {
      expect((await saveProposedTypesAction(proposed)).error).toBeTruthy();
    }
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("conserva quién revisó una lista que ya lo estaba", async () => {
    await saveConsultationStepAction(["insurers"]);
    expect(calls("PATCH")[0]).toEqual([
      "/settings/setup-status/reviews",
      { insurers: true },
    ]);
    apiFetch.mockClear();
    await saveConsultationStepAction([]);
    expect(calls("PATCH")).toEqual([
      [ASSISTANT, { confirmedStep: "consultation" }],
    ]);
  });

  it("si no se puede apuntar la salida, no sale: Inicio lo volvería a abrir", async () => {
    apiFetch.mockRejectedValueOnce(new Error("red"));
    expect((await leaveSetupAction("later", "/dashboard")).error).toBeTruthy();
    expect(redirect).not.toHaveBeenCalled();
    await leaveSetupAction("later", "/dashboard");
    expect(redirect).toHaveBeenCalledWith("/dashboard");
  });
});
