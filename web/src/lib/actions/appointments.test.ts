import { beforeEach, describe, expect, it, vi } from "vitest";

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
  cancelAppointmentInPlaceAction,
  createAppointmentFromAgendaAction,
  deleteAppointmentAction,
  deleteAppointmentInPlaceAction,
  getAppointmentToEditAction,
  getBookingMonthAction,
  getMonthAppointmentsAction,
  getNextAppointmentsAction,
  setAppointmentStatusAction,
  undoAppointmentStatusAction,
  undoCancelAppointmentAction,
  updateAppointmentAction,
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
  it("sin fecha de nacimiento crea igualmente el paciente y la cita", async () => {
    apiFetch
      .mockResolvedValueOnce({ id: "p1" })
      .mockResolvedValueOnce({ id: "a1" });
    const result = await createAppointmentFromAgendaAction(
      {},
      form({ patientDateOfBirth: "" }),
    );
    expect(result).toEqual({ success: true });
    expect(apiFetch.mock.calls[0][1].body).not.toHaveProperty("dateOfBirth");
  });

  it("envía la aseguradora elegida al crear el paciente", async () => {
    apiFetch
      .mockResolvedValueOnce({ id: "p1" })
      .mockResolvedValueOnce({ id: "a1" });
    await createAppointmentFromAgendaAction(
      {},
      form({ patientInsuranceEntityId: "ins-1" }),
    );
    expect(apiFetch.mock.calls[0][1].body).toMatchObject({
      insuranceEntityId: "ins-1",
      dateOfBirth: "1990-05-01",
    });
  });

  it("sin aseguradora no envía el campo", async () => {
    apiFetch
      .mockResolvedValueOnce({ id: "p1" })
      .mockResolvedValueOnce({ id: "a1" });
    await createAppointmentFromAgendaAction({}, form());
    expect(apiFetch.mock.calls[0][1].body).not.toHaveProperty(
      "insuranceEntityId",
    );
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

  it("si solo falla la cita, devuelve el paciente ya creado", async () => {
    const patient = {
      id: "p1",
      firstName: "Ana",
      lastName: "García",
      documentId: null,
      phone: "600123123",
      phone2: null,
      insuranceEntityId: "i1",
    };
    apiFetch
      .mockResolvedValueOnce({ ...patient, notes: "no sale" })
      .mockRejectedValueOnce(new ApiError(409, "Esa hora ya está ocupada"))
      .mockResolvedValueOnce([{ id: "i1", name: "Aseguradora Uno" }]);
    const result = await createAppointmentFromAgendaAction({}, form());
    expect(result.success).toBeUndefined();
    expect(result.createdPatient).toEqual({
      ...patient,
      insuranceName: "Aseguradora Uno",
    });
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

  it("pinta junto al documento el rechazo por la letra del DNI", async () => {
    const message =
      "La letra del documento no corresponde a ese DNI. Revisa el número y la letra.";
    apiFetch.mockRejectedValueOnce(new ApiError(400, message));
    const result = await createAppointmentFromAgendaAction(
      {},
      form({ patientDocumentId: "12345678A" }),
    );
    expect(result.fieldErrors).toEqual({ patientDocumentId: message });
    expect(result.error).toBeUndefined();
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

// Antes daba «Busca un paciente o crea uno nuevo.» abajo, lejos del buscador.
describe("cita para un paciente que ya existe", () => {
  it("sin paciente elegido, el error va junto al buscador", async () => {
    const result = await createAppointmentFromAgendaAction(
      {},
      form({ mode: "existing", patientId: "" }),
    );
    expect(result).toEqual({
      fieldErrors: {
        patientSearch: "Elige un paciente de la lista o crea uno nuevo.",
      },
    });
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe("getMonthAppointmentsAction", () => {
  it("devuelve las citas posteriores a la 100 y no consulta /patients", async () => {
    mockApi(Array.from({ length: 101 }, (_, i) => appointment(i)));

    const result = await getMonthAppointmentsAction(2026, 11);

    expect(result).toHaveLength(101);
    expect(result[100].id).toBe("a0100");
    expect(result[0].patientName).toBe("Paciente 0");
    expect(result[1].patientName).toBeNull();
    const paths = apiFetch.mock.calls.map(([path]) => path as string);
    expect(paths.some((path) => path.startsWith("/patients"))).toBe(false);
  });
});

describe("getBookingMonthAction", () => {
  it("devuelve lo que ocupa hueco, también de la segunda página, sin decir de quién es", async () => {
    const schedule = { days: [] };
    mockApi(
      Array.from({ length: 101 }, (_, i) => appointment(i)),
      schedule,
    );

    const result = await getBookingMonthAction(2026, 11);

    expect(result.appointments).toHaveLength(101);
    expect(result.appointments[100]).toEqual({
      id: "a0100",
      scheduledAt: "2026-12-07T08:00:00.000Z",
      durationMinutes: 30,
      status: "scheduled",
      practitionerId: "doc",
    });
    expect(result.schedule).toEqual(schedule);
    // Sin poder leer las de la clínica, las de una recién creada.
    expect(result.defaultDurationMinutes).toBe(30);
    expect(result.durationOptions).toEqual([15, 30, 45, 60]);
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

  it("eliminar desde la ficha de la cita sigue redirigiendo a la Agenda", async () => {
    apiFetch.mockResolvedValue({});
    await deleteAppointmentAction("abc-123");
    expect(redirect).toHaveBeenCalledWith("/appointments");
  });
});

describe("urgencia fuera de horario", () => {
  it("solo la pide si el formulario la marca", async () => {
    apiFetch
      .mockResolvedValueOnce({ id: "p1" })
      .mockResolvedValueOnce({ id: "a1" });
    await createAppointmentFromAgendaAction(
      {},
      form({ outOfHoursUrgent: "true" }),
    );
    expect(apiFetch.mock.calls[1][1].body).toMatchObject({
      outOfHoursUrgent: true,
    });

    apiFetch.mockClear();
    apiFetch
      .mockResolvedValueOnce({ id: "p1" })
      .mockResolvedValueOnce({ id: "a1" });
    await createAppointmentFromAgendaAction({}, form());
    expect(apiFetch.mock.calls[1][1].body).not.toHaveProperty(
      "outOfHoursUrgent",
    );
  });
});

describe("cambio de estado de un clic", () => {
  it("cambia el estado y refresca Agenda, la cita e Inicio", async () => {
    apiFetch.mockResolvedValue({});
    expect(await setAppointmentStatusAction("abc-123", "arrived")).toEqual({
      success: true,
    });
    expect(apiFetch).toHaveBeenCalledWith("/appointments/abc-123", {
      method: "PATCH",
      body: { status: "arrived" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/appointments");
    expect(revalidatePath).toHaveBeenCalledWith("/appointments/abc-123");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("solo acepta los estados de un clic y un id válido", async () => {
    expect(
      await setAppointmentStatusAction("abc-123", "cancelled"),
    ).toHaveProperty("error");
    expect(await setAppointmentStatusAction("a/b", "completed")).toHaveProperty(
      "error",
    );
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("devuelve el error de la API en lugar de lanzarlo", async () => {
    apiFetch.mockRejectedValue(new ApiError(403, "No tienes permiso."));
    expect(await setAppointmentStatusAction("abc-123", "no_show")).toEqual({
      error: "No tienes permiso.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

// «Deshacer» en el aviso de un cambio de un clic.
describe("deshacer un cambio de un clic", () => {
  it("vuelve al estado de antes y refresca lo mismo", async () => {
    apiFetch.mockResolvedValue({});
    expect(await undoAppointmentStatusAction("abc-123", "confirmed")).toEqual({
      success: true,
    });
    expect(apiFetch).toHaveBeenCalledWith("/appointments/abc-123", {
      method: "PATCH",
      body: { status: "confirmed" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("solo a un estado desde el que se ofrece un cambio de un clic", async () => {
    for (const status of ["completed", "cancelled", "no_show"] as const) {
      expect(
        await undoAppointmentStatusAction("abc-123", status),
      ).toHaveProperty("error");
    }
    expect(
      await undoAppointmentStatusAction("a/b", "scheduled"),
    ).toHaveProperty("error");
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

// Revisión de UX (bloque C4): en el buscador no se veía la próxima cita del
// paciente; cambiarla eran siete pasos.
describe("la próxima cita de los pacientes encontrados", () => {
  const cita = (id: string, status: string) => ({
    id,
    status,
    scheduledAt: "2030-01-20T09:00:00.000Z",
    practitionerName: "Ana Pérez",
    practitionerHonorific: "Dra.",
  });

  it("pide las de cada uno y se queda con la primera que sigue pendiente", async () => {
    apiFetch.mockImplementation(async (path: string) =>
      path.includes("patientId=p1")
        ? { data: [cita("a0", "cancelled"), cita("a1", "confirmed")] }
        : { data: [] },
    );
    expect(await getNextAppointmentsAction(["p1", "p2"])).toEqual({
      p1: {
        id: "a1",
        scheduledAt: "2030-01-20T09:00:00.000Z",
        practitionerName: "Ana Pérez",
        practitionerHonorific: "Dra.",
      },
    });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(apiFetch.mock.calls[0][0]).toMatch(
      /^\/appointments\?patientId=p1&from=[^&]+&pageSize=5$/,
    );
  });

  it("si la de uno falla (sin acceso a la Agenda), ese se queda sin ella y los demás no", async () => {
    apiFetch.mockImplementation(async (path: string) => {
      if (path.includes("patientId=p1")) throw new ApiError(403, "No");
      return { data: [cita("a2", "scheduled")] };
    });
    expect(Object.keys(await getNextAppointmentsAction(["p1", "p2"]))).toEqual([
      "p2",
    ]);
  });

  it("no pide ids que no lo sean, ni repetidos, ni más de diez", async () => {
    apiFetch.mockResolvedValue({ data: [] });
    await getNextAppointmentsAction(["../x", "a?b", "p1", "p1"]);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    apiFetch.mockClear();
    await getNextAppointmentsAction(
      Array.from({ length: 25 }, (_, i) => `p${i}`),
    );
    expect(apiFetch).toHaveBeenCalledTimes(10);
    expect(await getNextAppointmentsAction("p1" as never)).toEqual({});
  });
});

// Revisión de UX (bloque A4): cancelar no ofrecía «Deshacer».
describe("deshacer una cancelación", () => {
  it("vuelve al estado que tenía, sea cual sea, y refresca lo mismo", async () => {
    apiFetch.mockResolvedValue({});
    for (const status of ["scheduled", "confirmed", "completed"] as const) {
      expect(await undoCancelAppointmentAction("abc-123", status)).toEqual({
        success: true,
      });
      expect(apiFetch).toHaveBeenLastCalledWith("/appointments/abc-123", {
        method: "PATCH",
        body: { status },
      });
    }
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("si el hueco ya se dio a otra cita, devuelve lo que dice el servidor", async () => {
    apiFetch.mockRejectedValueOnce(
      new ApiError(
        409,
        "Ese profesional ya tiene una cita que se solapa con ese horario",
      ),
    );
    expect(await undoCancelAppointmentAction("abc-123", "scheduled")).toEqual({
      error: "Ese profesional ya tiene una cita que se solapa con ese horario",
    });
  });

  it("no acepta «cancelada», un estado inventado ni un id que no lo sea", async () => {
    expect(
      await undoCancelAppointmentAction("abc-123", "cancelled"),
    ).toHaveProperty("error");
    expect(
      await undoCancelAppointmentAction("abc-123", "otro" as never),
    ).toHaveProperty("error");
    expect(
      await undoCancelAppointmentAction("a/b", "scheduled"),
    ).toHaveProperty("error");
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe("updateAppointmentAction cuando no se puede dar a esa hora", () => {
  const fail = async (message: string) => {
    apiFetch.mockRejectedValueOnce(new ApiError(400, message));
    return updateAppointmentAction("a1", {}, form());
  };

  it("un festivo se señala en la fecha, con su nombre", async () => {
    const message =
      "Ese día es festivo (Epifanía del Señor) y la clínica está cerrada";
    expect((await fail(message)).fieldErrors).toEqual({ date: message });
  });

  it.each([
    "La clínica está cerrada a esa hora",
    "Quien atiende la cita no pasa consulta a esa hora",
    "La hora elegida está fuera del horario configurado de la clínica para ese día",
  ])("«%s» se señala en la hora", async (message) => {
    expect((await fail(message)).fieldErrors).toEqual({ time: message });
  });

  it("envía la urgencia fuera de horario elegida al buscar hueco", async () => {
    apiFetch.mockResolvedValueOnce({ id: "a1", patientId: "p1" });
    await updateAppointmentAction("a1", {}, form({ outOfHoursUrgent: "true" }));
    expect(apiFetch.mock.calls[0][1].body.outOfHoursUrgent).toBe(true);
  });
});

describe("getAppointmentToEditAction", () => {
  it("un profesional recibe la cita sin lista de profesionales", async () => {
    const replies: Record<string, unknown> = {
      "/appointments/a1": { id: "a1" },
      "/auth/me": { role: "profesional" },
    };
    apiFetch.mockImplementation((path: string) =>
      Promise.resolve(replies[path] ?? []),
    );
    const { data, error } = await getAppointmentToEditAction("a1");
    expect(error).toBeUndefined();
    expect(data).toMatchObject({
      appointment: { id: "a1" },
      practitioners: null,
    });
  });

  it("no pide nada con un identificador raro, y si falla lo dice", async () => {
    expect((await getAppointmentToEditAction("../users")).error).toBe(
      "La cita no es válida.",
    );
    expect(apiFetch).not.toHaveBeenCalled();
    apiFetch.mockRejectedValue(new ApiError(404, "Cita no encontrada"));
    expect((await getAppointmentToEditAction("a1")).error).toMatch(
      /No se ha podido abrir la cita/,
    );
  });
});
