import { describe, expect, it } from "vitest";
import {
  consultationActionLabel,
  todaysOpenAppointment,
} from "./start-consultation";
import type { AppointmentStatus } from "./types";

// 23 de diciembre, 16:30 en la clínica (Madrid, UTC+1).
const NOW = new Date("2026-12-23T15:30:00Z");
const appt = (id: string, scheduledAt: string, status: AppointmentStatus) => ({
  id,
  scheduledAt,
  status,
});

// «Nueva consulta» en la ficha no salía de la cita de hoy: al firmar, la cita
// se quedaba abierta y acababa en «citas sin cerrar».
describe("todaysOpenAppointment", () => {
  it("la cita de hoy que sigue abierta; ni la de otro día ni una cerrada", () => {
    expect(
      todaysOpenAppointment(
        [
          appt("ayer", "2026-12-22T16:00:00Z", "scheduled"),
          appt("cancelada", "2026-12-23T09:00:00Z", "cancelled"),
          appt("hecha", "2026-12-23T10:00:00Z", "completed"),
          appt("hoy", "2026-12-23T16:00:00Z", "confirmed"),
          appt("mañana", "2026-12-24T09:00:00Z", "scheduled"),
        ],
        NOW,
      )?.id,
    ).toBe("hoy");
    expect(
      todaysOpenAppointment(
        [appt("no-vino", "2026-12-23T08:00:00Z", "no_show")],
        NOW,
      ),
    ).toBeNull();
  });

  it("cuenta el día de la clínica: las 00:30 del 24 en Madrid ya es mañana", () => {
    expect(
      todaysOpenAppointment(
        [appt("madrugada", "2026-12-23T23:30:00Z", "scheduled")],
        NOW,
      ),
    ).toBeNull();
  });

  it("con varias, la que ya está en consulta, luego la de quien llegó, luego la más cercana", () => {
    const morning = appt("mañana", "2026-12-23T08:00:00Z", "scheduled");
    const soon = appt("pronto", "2026-12-23T16:00:00Z", "scheduled");
    const arrived = appt("llegó", "2026-12-23T18:00:00Z", "arrived");
    const inside = appt("dentro", "2026-12-23T19:00:00Z", "in_consultation");
    expect(todaysOpenAppointment([morning, soon], NOW)?.id).toBe("pronto");
    expect(todaysOpenAppointment([morning, soon, arrived], NOW)?.id).toBe(
      "llegó",
    );
    expect(
      todaysOpenAppointment([morning, soon, arrived, inside], NOW)?.id,
    ).toBe("dentro");
  });
});

describe("consultationActionLabel", () => {
  it("dice lo que va a hacer el botón", () => {
    expect(consultationActionLabel(null)).toBe("Iniciar consulta");
    expect(consultationActionLabel(undefined)).toBe("Iniciar consulta");
    expect(consultationActionLabel("borrador")).toBe("Seguir consulta");
    expect(consultationActionLabel("firmada")).toBe("Ver consulta");
  });
});
