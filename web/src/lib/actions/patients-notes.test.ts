import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { ApiError } from "@/lib/api";
import { updatePatientAction } from "./patients";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

const base = {
  firstName: "Ana",
  lastName: "Pérez",
  dateOfBirth: "1990-01-01",
  phone: "600000000",
};

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockResolvedValue({});
});

function sentBody(): Record<string, unknown> {
  const [, init] = apiFetch.mock.calls[0] as [
    string,
    { body: Record<string, unknown> },
  ];
  return init.body;
}

describe("updatePatientAction y la historia clínica", () => {
  it("no envía notes si el formulario no tiene ese campo (Editar desde la ficha)", async () => {
    await updatePatientAction("p1", {}, form(base));
    expect(sentBody()).not.toHaveProperty("notes");
  });

  it("envía notes, también vacía, si el formulario lo lleva (alta o listado)", async () => {
    await updatePatientAction("p1", {}, form({ ...base, notes: "" }));
    expect(sentBody()).toHaveProperty("notes", null);
    apiFetch.mockClear();
    await updatePatientAction("p1", {}, form({ ...base, notes: "Otitis" }));
    expect(sentBody()).toHaveProperty("notes", "Otitis");
  });
});

// El formulario de edición del listado (PatientForm) no lleva «Primera
// consulta»: mandar null ahí borraba la fecha puesta a mano en la ficha.
describe("updatePatientAction y la primera consulta", () => {
  it("no envía firstConsultationOverride si el formulario no tiene ese campo", async () => {
    await updatePatientAction("p1", {}, form(base));
    expect(sentBody()).not.toHaveProperty("firstConsultationOverride");
  });

  it("la envía, también vacía, si el formulario la lleva (Datos del paciente)", async () => {
    await updatePatientAction(
      "p1",
      {},
      form({ ...base, firstConsultationOverride: "" }),
    );
    expect(sentBody()).toHaveProperty("firstConsultationOverride", null);
    apiFetch.mockClear();
    await updatePatientAction(
      "p1",
      {},
      form({ ...base, firstConsultationOverride: "2020-03-01" }),
    );
    expect(sentBody()).toHaveProperty(
      "firstConsultationOverride",
      "2020-03-01",
    );
  });
});

describe("updatePatientAction y la letra del DNI", () => {
  it("pinta el rechazo de la API junto al documento", async () => {
    const message =
      "La letra del documento no corresponde a ese DNI. Revisa el número y la letra.";
    apiFetch.mockRejectedValueOnce(new ApiError(400, message));
    const result = await updatePatientAction(
      "p1",
      {},
      form({ ...base, documentId: "12345678A" }),
    );
    expect(result.fieldErrors).toEqual({ documentId: message });
    expect(result.error).toBeUndefined();
  });
});
