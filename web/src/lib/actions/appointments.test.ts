import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { ApiError } from "@/lib/api";
import { createAppointmentFromAgendaAction } from "./appointments";

function form(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  const fields: Record<string, string> = {
    mode: "new",
    patientFirstName: "Ana",
    patientLastName: "García",
    patientDateOfBirth: "1990-05-01",
    patientPhone: "600123123",
    date: "2026-12-10",
    time: "10:00",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createAppointmentFromAgendaAction con paciente nuevo", () => {
  it("avisa solo en la fecha de nacimiento si falta, sin llamar a la API", async () => {
    const result = await createAppointmentFromAgendaAction(
      {},
      form({ patientDateOfBirth: "" }),
    );
    expect(result.fieldErrors).toEqual({
      patientDateOfBirth: "Indica la fecha de nacimiento del paciente.",
    });
    expect(result.fieldErrors).not.toHaveProperty("date");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("devuelve todos los datos que faltan en el orden del formulario", async () => {
    const result = await createAppointmentFromAgendaAction(
      {},
      form({
        patientFirstName: " ",
        patientLastName: "",
        patientDateOfBirth: "",
        patientPhone: "",
      }),
    );
    expect(Object.keys(result.fieldErrors ?? {})).toEqual([
      "patientFirstName",
      "patientLastName",
      "patientDateOfBirth",
      "patientPhone",
    ]);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("crea el paciente y después la cita cuando están todos los datos", async () => {
    apiFetch
      .mockResolvedValueOnce({ id: "p1" })
      .mockResolvedValueOnce({ id: "a1" });
    const result = await createAppointmentFromAgendaAction({}, form());
    expect(result).toEqual({ success: true });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(apiFetch.mock.calls[0][0]).toBe("/patients");
    expect(apiFetch.mock.calls[0][1]).toMatchObject({ method: "POST" });
    expect(apiFetch.mock.calls[1][0]).toBe("/patients/p1/appointments");
    expect(apiFetch.mock.calls[1][1]).toMatchObject({ method: "POST" });
  });

  it("pinta en la fecha de nacimiento, no en la de la cita, el rechazo de la API", async () => {
    apiFetch.mockRejectedValueOnce(
      new ApiError(400, "dateOfBirth no es una fecha válida"),
    );
    const result = await createAppointmentFromAgendaAction(
      {},
      form({ patientDateOfBirth: "31/02/1990" }),
    );
    expect(result.fieldErrors).toEqual({
      patientDateOfBirth: "Fecha de nacimiento no es una fecha válida",
    });
    expect(result.fieldErrors).not.toHaveProperty("date");
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});
