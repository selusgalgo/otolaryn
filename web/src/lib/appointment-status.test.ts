import { describe, expect, it } from "vitest";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUSES,
  isPendingAppointment,
} from "./appointment-status";

describe("estados de cita", () => {
  it("ofrece Confirmada entre Programada y Completada", () => {
    expect(APPOINTMENT_STATUSES).toEqual([
      "scheduled",
      "confirmed",
      "completed",
      "cancelled",
      "no_show",
    ]);
    expect(APPOINTMENT_STATUS_LABELS.confirmed).toBe("Confirmada");
  });

  it("solo programada y confirmada son citas pendientes", () => {
    expect(APPOINTMENT_STATUSES.filter(isPendingAppointment)).toEqual([
      "scheduled",
      "confirmed",
    ]);
  });
});
