import { describe, expect, it } from "vitest";
import type { WhatsappBookingSettings } from "@/lib/types";
import {
  checkStepStatus,
  connectionStepStatus,
  connectionSummary,
  rulesStepStatus,
} from "./whatsapp-setup";

const settings = (
  over: Partial<WhatsappBookingSettings> = {},
): WhatsappBookingSettings =>
  ({
    practitionerIds: [],
    clinicEnabled: false,
    ...over,
  }) as WhatsappBookingSettings;
const type = (whatsapp: boolean) => ({
  id: "t",
  name: "Primera visita",
  durationMinutes: 30,
  practitionerIds: [],
  whatsapp,
});

describe("pasos de WhatsApp", () => {
  it("la conexión va de pendiente a completada, y requiere atención si falla", () => {
    expect(connectionStepStatus({ status: "not_connected" })).toBe("pending");
    expect(connectionStepStatus({ status: "pending" })).toBe("in_progress");
    expect(connectionStepStatus({ status: "ready" })).toBe("done");
    expect(
      connectionStepStatus({ status: "ready", lastCheckError: "Sin acceso" }),
    ).toBe("attention");
    expect(connectionStepStatus({ status: "disconnected" })).toBe("attention");
  });

  it("las reglas se completan con un profesional y un tipo de cita de WhatsApp, haya o no conexión", () => {
    expect(rulesStepStatus(settings(), [type(true)])).toBe("in_progress");
    expect(rulesStepStatus(settings(), [type(false)])).toBe("pending");
    expect(
      rulesStepStatus(settings({ practitionerIds: ["ana"] }), [type(true)]),
    ).toBe("done");
  });

  it("sin conexión activa no hay nada que comprobar", () => {
    const open = settings({ clinicEnabled: true });
    expect(checkStepStatus({ status: "pending" }, open)).toBe("pending");
    expect(checkStepStatus({ status: "ready" }, open)).toBe("in_progress");
    expect(
      checkStepStatus(
        { status: "ready", lastCheckedAt: "2026-12-19T10:00:00Z" },
        open,
      ),
    ).toBe("done");
    expect(
      checkStepStatus(
        { status: "ready", lastCheckedAt: "2026-12-19T10:00:00Z" },
        settings(),
      ),
    ).toBe("in_progress");
  });

  it("dice si está conectado y con qué número", () => {
    expect(
      connectionSummary({ status: "ready", displayPhoneNumber: "+34 600" }),
    ).toBe("Conectado con el +34 600");
    expect(connectionSummary({ status: "not_connected" })).toBe("Sin conectar");
  });
});
