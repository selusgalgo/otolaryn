import { describe, expect, it } from "vitest";
import { nextAppointment } from "./patient-appointments";
import type { Appointment, AppointmentStatus } from "./types";

const appt = (id: string, status: AppointmentStatus) =>
  ({ id, status }) as Appointment;

describe("nextAppointment", () => {
  it("salta las canceladas y los no presentados", () => {
    expect(
      nextAppointment([
        appt("a", "cancelled"),
        appt("b", "no_show"),
        appt("c", "confirmed"),
      ])?.id,
    ).toBe("c");
    expect(nextAppointment([])).toBeNull();
    expect(nextAppointment(null)).toBeNull();
  });
});
