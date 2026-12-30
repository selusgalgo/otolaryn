import { describe, expect, it } from "vitest";
import { bookedWhileClosed, busyHours, peakText } from "./busy-hours";
import type { Schedule } from "./types";

// Hora de la clínica en invierno: UTC+1. El 12/01/2026 es lunes.
const at = (day: number, hhmm: string, status = "completed") => ({
  scheduledAt: `2026-01-${String(day).padStart(2, "0")}T${hhmm}:00+01:00`,
  status: status as "completed",
});
const many = (n: number, day: number, hhmm: string) =>
  Array.from({ length: n }, () => at(day, hhmm));

describe("horas con más citas", () => {
  it("cuenta por hora de inicio en la hora de la clínica, sin las canceladas", () => {
    const result = busyHours([
      ...many(12, 12, "10:00"),
      ...many(6, 12, "10:30"),
      ...many(5, 13, "12:15"),
      at(13, "10:00", "cancelled"),
      // 23:30 UTC es la 00:30 del día siguiente en la clínica.
      { scheduledAt: "2026-01-13T23:30:00.000Z", status: "no_show" as const },
    ]);
    expect(result.total).toBe(24);
    expect(result.hours.find((h) => h.hour === 10)?.count).toBe(18);
    expect(result.hours.find((h) => h.hour === 11)?.count).toBe(0);
    expect(result.hours.find((h) => h.hour === 12)?.count).toBe(5);
    expect(result.hours[0]).toEqual({ hour: 0, count: 1 });
    expect(result.peak?.hour).toBe(10);
  });

  it("con menos de 20 citas no señala ninguna hora", () => {
    const result = busyHours(many(19, 12, "10:00"));
    expect(result.total).toBe(19);
    expect(result.peak).toBeNull();
    expect(busyHours([]).hours).toEqual([]);
  });

  it("solo nombra los días que de verdad destacan", () => {
    // Martes 13 y jueves 15 se llevan casi todo lo de las 10.
    const marked = busyHours([
      ...many(9, 13, "10:00"),
      ...many(8, 15, "10:00"),
      ...many(2, 12, "10:00"),
      ...many(3, 14, "09:00"),
    ]);
    expect(marked.peak?.weekdays).toEqual([2, 4]);
    expect(peakText(marked.peak!)).toBe(
      "de 10:00 a 11:00, sobre todo los martes y los jueves",
    );
    // Parejo de lunes a viernes: solo la hora.
    const even = busyHours(
      [12, 13, 14, 15, 16].flatMap((day) => many(5, day, "16:00")),
    );
    expect(even.peak?.weekdays).toEqual([]);
    expect(peakText(even.peak!)).toBe("de 16:00 a 17:00");
  });
});

describe("reservas por WhatsApp con la clínica cerrada", () => {
  // En el horario, 0 es lunes: abre de lunes a viernes, mañana y tarde.
  const schedule: Schedule = {
    days: [0, 1, 2, 3, 4].map((weekday) => ({
      weekday,
      slots: [
        { startTime: "09:00", endTime: "13:00" },
        { startTime: "16:00", endTime: "20:00" },
      ],
    })),
    absences: [
      {
        practitionerId: null,
        startsOn: "2026-01-06",
        endsOn: "2026-01-06",
        startTime: null,
        endTime: null,
        holiday: "Reyes",
      },
    ],
  } as Schedule;
  const booked = (createdAt: string, bookingSource = "whatsapp") => ({
    createdAt,
    bookingSource: bookingSource as "whatsapp",
  });

  it("cuenta las hechas fuera de horario, a mediodía, en fin de semana o en festivo", () => {
    expect(
      bookedWhileClosed(
        [
          booked("2026-01-12T22:30:00+01:00"), // lunes por la noche
          booked("2026-01-12T14:00:00+01:00"), // entre la mañana y la tarde
          booked("2026-01-17T11:00:00+01:00"), // sábado
          booked("2026-01-06T10:00:00+01:00"), // festivo
          booked("2026-01-12T10:00:00+01:00"), // abierto: no cuenta
          booked("2026-01-12T19:59:00+01:00"), // abierto: no cuenta
        ],
        schedule,
      ),
    ).toBe(4);
  });

  it("no cuenta las dadas a mano ni las anteriores a registrar el origen", () => {
    expect(
      bookedWhileClosed(
        [
          booked("2026-01-12T22:30:00+01:00", "manual"),
          booked("2026-01-12T22:30:00+01:00", "unknown"),
          { createdAt: "2026-01-12T22:30:00+01:00" },
        ],
        schedule,
      ),
    ).toBe(0);
  });
});
