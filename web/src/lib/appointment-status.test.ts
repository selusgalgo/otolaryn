import { describe, expect, it } from "vitest";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUSES,
  quickNextStatuses,
} from "./appointment-status";

describe("estados de cita", () => {
  it("ofrece los estados en el orden en que avanza la cita", () => {
    expect(APPOINTMENT_STATUSES).toEqual([
      "scheduled",
      "confirmed",
      "arrived",
      "in_consultation",
      "completed",
      "cancelled",
      "no_show",
    ]);
    expect(APPOINTMENT_STATUS_LABELS.confirmed).toBe("Confirmada");
    expect(APPOINTMENT_STATUS_LABELS.arrived).toBe("Ha llegado");
    expect(APPOINTMENT_STATUS_LABELS.in_consultation).toBe("En consulta");
  });

  it("con un clic solo se avanza", () => {
    expect(quickNextStatuses("scheduled")).toEqual([
      "arrived",
      "in_consultation",
      "completed",
      "no_show",
    ]);
    expect(quickNextStatuses("arrived")).toEqual([
      "in_consultation",
      "completed",
    ]);
    expect(quickNextStatuses("in_consultation")).toEqual(["completed"]);
    expect(quickNextStatuses("completed")).toEqual([]);
    expect(quickNextStatuses("cancelled")).toEqual([]);
    expect(quickNextStatuses("no_show")).toEqual([]);
  });
});
