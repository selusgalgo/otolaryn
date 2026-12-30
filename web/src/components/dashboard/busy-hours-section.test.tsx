import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Schedule } from "@/lib/types";
import { BusyHoursSection } from "./busy-hours-section";

const fetchAll = vi.hoisted(() => vi.fn());
vi.mock("@/lib/appointments-range", () => ({ fetchAllAppointments: fetchAll }));

// 0 es lunes: abre de lunes a viernes por la mañana.
const schedule = {
  days: [0, 1, 2, 3, 4].map((weekday) => ({
    weekday,
    slots: [{ startTime: "09:00", endTime: "13:00" }],
  })),
} as Schedule;
// 25 citas un martes a las 10, tres de ellas reservadas por WhatsApp de noche.
const appointments = Array.from({ length: 25 }, (_, i) => ({
  scheduledAt: "2030-01-08T10:00:00+01:00",
  status: "completed",
  bookingSource: i < 3 ? "whatsapp" : "manual",
  createdAt: "2030-01-07T22:30:00+01:00",
}));
const section = (props: Partial<Parameters<typeof BusyHoursSection>[0]> = {}) =>
  BusyHoursSection({
    todayKey: "2030-01-15",
    own: false,
    schedule,
    whatsapp: false,
    ...props,
  });

beforeEach(() => {
  fetchAll.mockReset();
  fetchAll.mockResolvedValue(appointments);
});

describe("Horas con más citas: lo que se pide", () => {
  it("pide las ocho semanas completas anteriores a hoy, en la hora de la clínica", async () => {
    render(await section());
    expect(fetchAll).toHaveBeenCalledExactlyOnceWith(
      // 56 días antes, a las 00:00 de la clínica (UTC+1 en invierno)…
      "2029-11-19T23:00:00.000Z",
      // …hasta justo antes de que empiece hoy.
      "2030-01-14T22:59:59.999Z",
      undefined,
    );
    expect(screen.getByText(/de 10:00 a 11:00/)).toBeVisible();
    expect(screen.queryByText(/WhatsApp/)).toBeNull();
  });

  it("un administrador en «Mis pacientes» pide solo las suyas", async () => {
    render(await section({ practitionerId: "yo", own: true }));
    expect(fetchAll.mock.calls[0][2]).toBe("yo");
    expect(screen.getByText(/Solo cuentan tus citas/)).toBeVisible();
  });

  it("con WhatsApp, cuenta las reservas hechas con la clínica cerrada", async () => {
    render(await section({ whatsapp: true }));
    expect(
      screen.getByText(/reservas por WhatsApp hechas con la clínica cerrada/),
    ).toHaveTextContent(/^3 reservas/);
  });

  it("si la API falla, Inicio se queda sin el gráfico en vez de romperse", async () => {
    fetchAll.mockRejectedValue(new Error("sin conexión"));
    expect(await section()).toBeNull();
  });
});
