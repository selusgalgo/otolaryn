import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OccupancyDayButton, OccupancyLegend } from "./occupancy-day";
import type { DaySchedule, Schedule } from "@/lib/types";

// Enero de 2030: el 15 es martes. De lunes a viernes, de 9 a 13.
const schedule: Schedule = {
  days: Array.from({ length: 7 }, (_, weekday): DaySchedule => ({
    weekday,
    slots: weekday < 5 ? [{ startTime: "09:00", endTime: "13:00" }] : [],
  })),
};

function renderDay(day: number, durationMinutes?: number) {
  render(
    <OccupancyDayButton
      date={new Date(2030, 0, day)}
      appointments={
        durationMinutes
          ? [
              {
                scheduledAt: `2030-01-${day}T09:00:00+01:00`,
                durationMinutes,
                status: "scheduled",
              },
            ]
          : []
      }
      schedule={schedule}
      isActive={false}
      isToday={day === 15}
      isPast={false}
      onClick={() => {}}
    />,
  );
  return screen.getByRole("button");
}
const dot = (button: HTMLElement) =>
  button.querySelector("[data-dot]")?.getAttribute("data-dot");

describe("Un día en el calendario", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-15T14:00:00+01:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("el punto sale de los huecos que quedan", () => {
    expect(dot(renderDay(16, 150))).toBe("partial");
  });

  it("con bastante hueco, en verde", () => {
    expect(dot(renderDay(17, 30))).toBe("free");
  });

  it("sin citas no lleva punto", () => {
    const button = renderDay(18);
    expect(dot(button)).toBeUndefined();
    expect(button).toHaveAccessibleName(/Sin citas/);
  });

  it("hoy, pasado el cierre, no ofrece hueco", () => {
    expect(renderDay(15)).toHaveAccessibleName(
      /Sin citas\. Jornada terminada$/,
    );
  });

  // Revisión de UX (bloque A5): con citas, hoy salía «Completo» en rojo cada
  // tarde al cerrar aunque el día hubiera estado medio vacío.
  it("hoy, pasado el cierre y con citas: «Jornada terminada» en gris, no «Completo» en rojo", () => {
    const button = renderDay(15, 30);
    expect(button).toHaveAccessibleName(/1 cita\. Jornada terminada$/);
    expect(button).not.toHaveAccessibleName(/Completo/);
    expect(dot(button)).toBe("none");
  });

  it("la leyenda dice qué es cada color", () => {
    render(<OccupancyLegend />);
    for (const label of ["Bastante hueco", "Poco hueco", "Completo"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});
