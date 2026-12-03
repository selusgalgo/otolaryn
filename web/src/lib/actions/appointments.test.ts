import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { ApiError } from "@/lib/api";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  cancelAppointmentAction,
  cancelAppointmentInPlaceAction,
  createAppointmentFromAgendaAction,
  deleteAppointmentAction,
  deleteAppointmentInPlaceAction,
  getDayFreeSlotsAction,
  getMonthAppointmentsAction,
  getNextFreeSlotsAction,
  rescheduleAppointmentAction,
} from "./appointments";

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

// Simula GET /appointments (pageSize máximo 100) y /settings/schedule sobre
// una lista ya ordenada; cualquier otra ruta falla el test.
function mockApi(
  appointments: Record<string, unknown>[],
  schedule?: unknown,
): void {
  apiFetch.mockImplementation((path: string) => {
    const url = new URL(path, "http://x");
    if (url.pathname === "/appointments") {
      const page = Number(url.searchParams.get("page") ?? "1");
      const pageSize = Number(url.searchParams.get("pageSize") ?? "20");
      return Promise.resolve({
        data: appointments.slice((page - 1) * pageSize, page * pageSize),
        total: appointments.length,
        page,
        pageSize,
      });
    }
    if (url.pathname === "/settings/schedule") return Promise.resolve(schedule);
    return Promise.reject(new Error(`Ruta inesperada: ${path}`));
  });
}

function appointment(i: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `a${String(i).padStart(4, "0")}`,
    scheduledAt: "2026-12-07T08:00:00.000Z",
    durationMinutes: 30,
    status: "scheduled",
    patientId: `p${i}`,
    patientName: i % 2 ? null : `Paciente ${i}`,
    practitionerId: "doc",
    ...overrides,
  };
}

describe("getMonthAppointmentsAction", () => {
  it("devuelve las citas posteriores a la 100 y no consulta /patients", async () => {
    mockApi(Array.from({ length: 101 }, (_, i) => appointment(i)));

    const result = await getMonthAppointmentsAction(2026, 11);

    expect(result).toHaveLength(101);
    expect(result[100].id).toBe("a0100");
    expect(result[0].patientName).toBe("Paciente 0");
    expect(result[1].patientName).toBe("—");
    const paths = apiFetch.mock.calls.map(([path]) => path as string);
    expect(paths.some((path) => path.startsWith("/patients"))).toBe(false);
  });
});

describe("getNextFreeSlotsAction", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("no propone un hueco ocupado por una cita de la segunda página", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T06:00:00.000Z"));
    const schedule = {
      days: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        slots: [{ startTime: "09:00", endTime: "10:00" }],
      })),
    };
    // 100 canceladas a las 08:00 y la 101 (página 2) ocupa las 09:00 de Madrid.
    mockApi(
      [
        ...Array.from({ length: 100 }, (_, i) =>
          appointment(i, {
            status: "cancelled",
            scheduledAt: "2026-12-07T07:00:00.000Z",
          }),
        ),
        appointment(100, { scheduledAt: "2026-12-07T08:00:00.000Z" }),
      ],
      schedule,
    );

    const slots = await getNextFreeSlotsAction(undefined, 1);

    expect(slots).toEqual(["2026-12-07T08:30:00.000Z"]);
  });
});

describe("getDayFreeSlotsAction", () => {
  // 2030-01-07 es lunes; en invierno Madrid va una hora por delante de UTC.
  const monday = {
    days: [{ weekday: 0, slots: [{ startTime: "09:00", endTime: "11:00" }] }],
  };

  it("devuelve todas las horas libres de ese día y solo de ese día", async () => {
    mockApi(
      [
        // 10:00 en Madrid, ese lunes.
        appointment(1, { scheduledAt: "2030-01-07T09:00:00.000Z" }),
        // Mismo hueco, pero otro día: no debe ocuparlo.
        appointment(2, { scheduledAt: "2030-01-08T08:00:00.000Z" }),
      ],
      monday,
    );

    const slots = await getDayFreeSlotsAction("2030-01-07", "doc", 30);

    // Una cita puede empezar justo al cierre (11:00), como en el resto de la app.
    expect(slots).toEqual(["09:00", "09:30", "10:30", "11:00"]);
    const query = new URL(
      apiFetch.mock.calls.find(([path]) =>
        (path as string).startsWith("/appointments"),
      )![0] as string,
      "http://x",
    ).searchParams;
    expect(query.get("practitionerId")).toBe("doc");
    expect(query.get("from")).toBe("2030-01-06T23:00:00.000Z");
    expect(query.get("to")).toBe("2030-01-07T22:59:59.999Z");
  });

  it("usa la duración elegida para buscar los huecos", async () => {
    mockApi(
      [appointment(1, { scheduledAt: "2030-01-07T08:00:00.000Z" })],
      monday,
    );

    expect(await getDayFreeSlotsAction("2030-01-07", "doc", 60)).toEqual([
      "09:30",
      "10:30",
    ]);
  });

  it.each([
    ["una fecha que no existe", "2030-02-31", 30],
    ["una fecha mal formada", "07/01/2030", 30],
    ["una fecha con basura detrás", "2030-01-07&x=1", 30],
    ["una duración de cero", "2030-01-07", 0],
    ["una duración por debajo del mínimo", "2030-01-07", 4],
    ["una duración por encima del máximo", "2030-01-07", 481],
    ["una duración con decimales", "2030-01-07", 7.5],
    ["una duración que no es un número", "2030-01-07", Number.NaN],
  ])("rechaza %s sin llamar a la API", async (_caso, dateKey, minutes) => {
    expect(await getDayFreeSlotsAction(dateKey, "doc", minutes)).toEqual([]);
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe("rescheduleAppointmentAction", () => {
  beforeEach(() => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({ patientId: "p1" });
  });

  it("no envía status al mover una cita", async () => {
    await rescheduleAppointmentAction("a1", "2026-12-10", "10:00", 30);

    const body = apiFetch.mock.calls[0][1].body as Record<string, unknown>;
    expect(body).not.toHaveProperty("status");
  });

  it("envía el status original al deshacer un movimiento", async () => {
    await rescheduleAppointmentAction(
      "a1",
      "2026-12-10",
      "10:00",
      30,
      "confirmed",
    );

    expect(apiFetch.mock.calls[0][1].body).toMatchObject({
      status: "confirmed",
    });
  });
});

describe("cancelar y eliminar sin redirigir", () => {
  it("cancela, refresca la agenda y no redirige", async () => {
    apiFetch.mockResolvedValue({});
    expect(await cancelAppointmentInPlaceAction("abc-123")).toEqual({
      success: true,
    });
    expect(apiFetch).toHaveBeenCalledWith("/appointments/abc-123", {
      method: "PATCH",
      body: { status: "cancelled" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/appointments");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("elimina, refresca la agenda y no redirige", async () => {
    apiFetch.mockResolvedValue(undefined);
    expect(await deleteAppointmentInPlaceAction("abc-123")).toEqual({
      success: true,
    });
    expect(apiFetch).toHaveBeenCalledWith("/appointments/abc-123", {
      method: "DELETE",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/appointments");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("devuelve el error de la API en lugar de lanzarlo", async () => {
    apiFetch.mockRejectedValue(new ApiError(403, "No tienes permiso."));
    expect(await deleteAppointmentInPlaceAction("abc-123")).toEqual({
      error: "No tienes permiso.",
    });
    apiFetch.mockRejectedValue(new Error("caída"));
    expect(await cancelAppointmentInPlaceAction("abc-123")).toEqual({
      error: "No se pudo cancelar la cita.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rechaza un id que no sea un identificador sin llamar a la API", async () => {
    for (const id of ["../patients/x", "a/b", "", "a?b"]) {
      expect(await cancelAppointmentInPlaceAction(id)).toHaveProperty("error");
      expect(await deleteAppointmentInPlaceAction(id)).toHaveProperty("error");
    }
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("las acciones de siempre siguen redirigiendo", async () => {
    apiFetch.mockResolvedValue({});
    await cancelAppointmentAction("abc-123");
    expect(redirect).toHaveBeenCalledWith("/appointments/abc-123");
    await deleteAppointmentAction("abc-123");
    expect(redirect).toHaveBeenCalledWith("/appointments");
  });
});
