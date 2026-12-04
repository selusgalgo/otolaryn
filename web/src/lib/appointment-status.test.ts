import { describe, expect, it } from "vitest";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUSES,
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
});
