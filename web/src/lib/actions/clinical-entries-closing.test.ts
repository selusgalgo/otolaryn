import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";

const apiFetch = vi.fn();
const redirect = vi.fn();
const revalidatePath = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => redirect(...args),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import {
  addClinicalEntryAddendumAction,
  createClinicalEntryAction,
  finalizeClinicalEntryDraftAction,
  reassignClinicalEntryAction,
  startConsultationFromAppointmentAction,
} from "./clinical-entries";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("firmar lleva a la consulta con el aviso de «firmada»", () => {
  it("al firmar un borrador y al guardar directamente", async () => {
    apiFetch.mockResolvedValue({ id: "e1", patientId: "p1" });
    const fields = form({ chiefComplaint: "Otalgia" });
    expect(
      (await finalizeClinicalEntryDraftAction("p1", "d1", {}, fields))
        .redirectTo,
    ).toBe("/patients/p1/clinical-entries/d1?firmada=1");
    expect((await createClinicalEntryAction("p1", {}, fields)).redirectTo).toBe(
      "/patients/p1/clinical-entries/e1?firmada=1",
    );
  });

  // Revalidar desde la acción hace que Next vuelva a pintar en la misma
  // respuesta la página del borrador, que ya sale cerrada: el formulario se
  // desmonta antes de navegar y el aviso de «Dar la próxima cita» no aparece.
  it("firmar un borrador no revalida: navega el formulario", async () => {
    apiFetch.mockResolvedValue({ id: "d1", patientId: "p1" });
    await finalizeClinicalEntryDraftAction(
      "p1",
      "d1",
      {},
      form({ chiefComplaint: "Otalgia" }),
    );
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("adendas", () => {
  it("exige motivo y contenido antes de llamar a la API", async () => {
    expect(
      await addClinicalEntryAddendumAction(
        "p1",
        "e1",
        {},
        form({ reason: "  ", content: "Texto" }),
      ),
    ).toEqual({ error: "Indica el motivo de la adenda." });
    expect(
      await addClinicalEntryAddendumAction(
        "p1",
        "e1",
        {},
        form({ reason: "Error de lado", content: "" }),
      ),
    ).toEqual({ error: "Escribe el contenido de la adenda." });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("envía motivo y contenido recortados y devuelve la adenda", async () => {
    const added = {
      id: "a1",
      reason: "Error de lado",
      content: "Oído izquierdo",
    };
    apiFetch.mockResolvedValue(added);
    const res = await addClinicalEntryAddendumAction(
      "p1",
      "e1",
      {},
      form({ reason: " Error de lado ", content: " Oído izquierdo " }),
    );
    expect(apiFetch).toHaveBeenCalledWith("/clinical-entries/e1/addenda", {
      method: "POST",
      body: { reason: "Error de lado", content: "Oído izquierdo" },
    });
    expect(res.addendum).toBe(added);
  });

  it("muestra el rechazo del servidor", async () => {
    apiFetch.mockRejectedValue(
      new ApiError(403, "Forbidden resource", undefined),
    );
    const res = await addClinicalEntryAddendumAction(
      "p1",
      "e1",
      {},
      form({ reason: "Motivo", content: "Texto" }),
    );
    expect(res.error).toBe("Forbidden resource");
  });
});

describe("reasignar", () => {
  it("exige profesional y motivo", async () => {
    expect(
      (
        await reassignClinicalEntryAction(
          "p1",
          "e1",
          {},
          form({ practitionerId: "", reason: "Baja" }),
        )
      ).error,
    ).toBe("Elige el nuevo profesional.");
    expect(
      (
        await reassignClinicalEntryAction(
          "p1",
          "e1",
          {},
          form({ practitionerId: "u2", reason: "" }),
        )
      ).error,
    ).toBe("Indica el motivo de la reasignación.");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("envía el nuevo profesional y el motivo", async () => {
    apiFetch.mockResolvedValue({});
    const res = await reassignClinicalEntryAction(
      "p1",
      "e1",
      {},
      form({ practitionerId: "u2", reason: "Baja de la doctora" }),
    );
    expect(apiFetch).toHaveBeenCalledWith("/clinical-entries/e1/reassign", {
      method: "POST",
      body: { practitionerId: "u2", reason: "Baja de la doctora" },
    });
    expect(res).toEqual({ success: true });
  });
});

describe("iniciar consulta desde una cita", () => {
  it("lleva a la consulta (nueva o la que ya tenía la cita)", async () => {
    apiFetch.mockResolvedValue({ id: "e9", patientId: "p7" });
    await startConsultationFromAppointmentAction("a1");
    expect(apiFetch).toHaveBeenCalledWith("/appointments/a1/consultation", {
      method: "POST",
    });
    expect(redirect).toHaveBeenCalledWith("/patients/p7/clinical-entries/e9");
  });

  // La API pasa la cita de hoy a «En consulta»: que Inicio y la Agenda lo
  // enseñen al volver.
  it("refresca la ficha, Inicio, la Agenda y la cita", async () => {
    apiFetch.mockResolvedValue({ id: "e9", patientId: "p7" });
    await startConsultationFromAppointmentAction("a1");
    for (const path of [
      "/patients/p7",
      "/dashboard",
      "/appointments",
      "/appointments/a1",
    ]) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
  });

  it("devuelve el motivo si no se puede (cita cancelada, borrador ajeno)", async () => {
    apiFetch.mockRejectedValue(
      new ApiError(
        409,
        "No se puede iniciar la consulta de una cita cancelada o no presentada",
        undefined,
      ),
    );
    expect(await startConsultationFromAppointmentAction("a1")).toEqual({
      error:
        "No se puede iniciar la consulta de una cita cancelada o no presentada",
    });
    expect(redirect).not.toHaveBeenCalled();
  });
});
