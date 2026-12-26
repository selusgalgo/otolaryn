import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { ApiError } from "@/lib/api";
import { completeFirstRecordAction, createPatientAction } from "./patients";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

// Lo que pinta el formulario de la primera ficha (PatientForm completo).
const base = {
  firstName: "Ana",
  lastName: "Pérez",
  phone: "600000000",
  drugAllergies: "",
  currentMedications: "Omeprazol",
  notes: "<p>Otitis de repetición</p>",
  antecedentes: JSON.stringify([
    { antecedenteTypeId: "t1", detalle: " 10/día " },
    { antecedenteTypeId: "t2", detalle: "" },
  ]),
};

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockImplementation(() => Promise.resolve({}));
});

function sent(): { url: string; body: Record<string, unknown> } {
  const [url, init] = apiFetch.mock.calls[0] as [
    string,
    { body: Record<string, unknown> },
  ];
  return { url, body: init.body };
}

describe("completeFirstRecordAction", () => {
  it("lo manda todo en una sola petición", async () => {
    const state = await completeFirstRecordAction("p1", {}, form(base));
    expect(state).toEqual({ success: true });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const { url, body } = sent();
    expect(url).toBe("/patients/p1/first-record");
    expect(body.patient).toMatchObject({
      firstName: "Ana",
      currentMedications: "Omeprazol",
      notes: "<p>Otitis de repetición</p>",
      drugAllergies: null,
      drugAllergiesStatus: "sin_preguntar",
    });
    expect(body.antecedentes).toEqual([
      { antecedenteTypeId: "t1", detalle: "10/día" },
      { antecedenteTypeId: "t2" },
    ]);
  });

  it("«Sin alergias conocidas» solo sin texto de alergias", async () => {
    await completeFirstRecordAction(
      "p1",
      {},
      form({ ...base, noKnownAllergies: "on" }),
    );
    expect(sent().body.patient).toMatchObject({
      drugAllergiesStatus: "sin_alergias",
    });

    apiFetch.mockClear();
    await completeFirstRecordAction(
      "p1",
      {},
      form({ ...base, drugAllergies: "Penicilina", noKnownAllergies: "on" }),
    );
    const patient = sent().body.patient as Record<string, unknown>;
    expect(patient.drugAllergies).toBe("Penicilina");
    expect(patient).not.toHaveProperty("drugAllergiesStatus");
  });

  it("devuelve el error de la API sin dar nada por guardado", async () => {
    apiFetch.mockImplementation(() =>
      Promise.reject(new ApiError(403, "No tienes permiso")),
    );
    const state = await completeFirstRecordAction("p1", {}, form(base));
    expect(state.success).toBeUndefined();
    expect(state.error).toBe("No tienes permiso");
  });

  it("rechaza antecedentes ilegibles sin llamar a la API", async () => {
    const state = await completeFirstRecordAction(
      "p1",
      {},
      form({ ...base, antecedentes: "{roto" }),
    );
    expect(state.error).toBe("No se pudieron leer los antecedentes.");
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe("createPatientAction", () => {
  beforeEach(() => {
    apiFetch.mockImplementation(() => Promise.resolve({ id: "p9" }));
  });

  it("devuelve quién es, para abrir su ficha", async () => {
    expect(await createPatientAction({}, form(base))).toEqual({
      success: true,
      patientId: "p9",
    });
    expect(sent().body).not.toHaveProperty("drugAllergiesStatus");
  });

  it("manda «Sin alergias conocidas» si se marca y no hay alergias escritas", async () => {
    await createPatientAction({}, form({ ...base, noKnownAllergies: "on" }));
    expect(sent().body.drugAllergiesStatus).toBe("sin_alergias");

    apiFetch.mockClear();
    await createPatientAction(
      {},
      form({ ...base, drugAllergies: "Penicilina", noKnownAllergies: "on" }),
    );
    expect(sent().body).not.toHaveProperty("drugAllergiesStatus");
  });
});
