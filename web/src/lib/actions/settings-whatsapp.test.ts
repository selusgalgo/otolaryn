import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import {
  activateWhatsappConnection,
  checkWhatsappConnection,
  updateWhatsappBookingAction,
} from "./settings";

beforeEach(() => apiFetch.mockReset());

describe("acciones de WhatsApp", () => {
  it("comprobar solo comprueba: no activa la conexión", async () => {
    apiFetch.mockResolvedValueOnce({ status: "pending" });
    await checkWhatsappConnection();
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch.mock.calls[0][0]).toBe(
      "/settings/whatsapp-connection/check",
    );
  });

  it("activar es un paso aparte, y después comprueba para saber el número", async () => {
    apiFetch
      .mockResolvedValueOnce({ status: "ready" })
      .mockResolvedValueOnce({ status: "ready", displayPhoneNumber: "+34 6" });
    const result = await activateWhatsappConnection();
    expect(apiFetch.mock.calls.map((call) => call[0])).toEqual([
      "/settings/whatsapp-connection/activate",
      "/settings/whatsapp-connection/check",
    ]);
    expect(result.connection?.displayPhoneNumber).toBe("+34 6");
  });

  it("solo guarda otro teléfono u otro horario si se marca expresamente", async () => {
    apiFetch.mockResolvedValue({});
    const data = new FormData();
    for (const [key, value] of Object.entries({
      horizonDays: "30",
      leadMinutes: "0",
      cancellationNoticeHours: "0",
      reminderHours: "0",
      receptionPhone: "600 000 000",
      receptionHours: "Mañanas",
    }))
      data.append(key, value);
    await updateWhatsappBookingAction({}, data);
    expect(apiFetch.mock.lastCall![1].body.features).toMatchObject({
      receptionPhone: "",
      receptionHours: "Mañanas",
      customReceptionHours: false,
    });

    data.append("ownReceptionPhone", "on");
    data.append("customReceptionHours", "on");
    await updateWhatsappBookingAction({}, data);
    expect(apiFetch.mock.lastCall![1].body.features).toMatchObject({
      receptionPhone: "600 000 000",
      customReceptionHours: true,
    });
  });
});
