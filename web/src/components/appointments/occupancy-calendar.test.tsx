import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OccupancyCalendar } from "./occupancy-calendar";
import type { DaySchedule, Schedule } from "@/lib/types";

// Enero de 2030: el 1 es martes y el 15 también.
const schedule: Schedule = {
  days: Array.from({ length: 7 }, (_, weekday): DaySchedule => ({
    weekday,
    slots: weekday < 5 ? [{ startTime: "09:00", endTime: "13:00" }] : [],
  })),
};

function renderCalendar(activeKey = "2030-01-15") {
  const onSelectDay = vi.fn();
  render(
    <OccupancyCalendar
      year={2030}
      month={0}
      appointmentsByDay={new Map()}
      schedule={schedule}
      todayKey="2030-01-10"
      activeKey={activeKey}
      onSelectDay={onSelectDay}
      dayTarget={(dateKey) => ({ href: `/appointments?date=${dateKey}` })}
    />,
  );
  return onSelectDay;
}
const days = () => screen.getByRole("group", { name: "Días de Enero 2030" });
const day = (n: number) =>
  within(days()).getByRole("button", {
    name: new RegExp(`, ${n} de enero de 2030`),
  });
const press = (key: string) =>
  fireEvent.keyDown(document.activeElement as Element, { key });

// Revisión de UX (bloque C5): elegir un día con el teclado eran decenas de
// pulsaciones del tabulador, una por cada día del mes.
describe("el calendario con el teclado", () => {
  it("el tabulador entra una sola vez, en el día marcado", () => {
    renderCalendar();
    const stops = [...days().children].filter(
      (cell) => cell.getAttribute("tabindex") !== "-1",
    );
    expect(stops).toEqual([day(15)]);
    expect(day(15)).toHaveAttribute("tabindex", "0");
  });

  it("las flechas mueven por días y por semanas; Inicio y Fin, al lunes y al domingo", () => {
    renderCalendar();
    day(15).focus();
    press("ArrowRight");
    expect(day(16)).toHaveFocus();
    press("ArrowDown");
    expect(day(23)).toHaveFocus();
    press("ArrowLeft");
    expect(day(22)).toHaveFocus();
    press("ArrowUp");
    expect(day(15)).toHaveFocus();
    press("Home");
    expect(day(14)).toHaveFocus();
    press("End");
    expect(day(20)).toHaveFocus();
  });

  it("moverse no elige el día: se elige al pulsarlo", () => {
    const onSelectDay = renderCalendar();
    day(15).focus();
    press("ArrowRight");
    expect(onSelectDay).not.toHaveBeenCalled();
    fireEvent.click(document.activeElement as Element);
    expect(onSelectDay).toHaveBeenCalledWith("2030-01-16");
  });

  it("desde el borde del mes se llega a los días del mes vecino", () => {
    renderCalendar("2030-01-01");
    day(1).focus();
    press("ArrowLeft");
    expect(document.activeElement).toHaveAttribute(
      "href",
      "/appointments?date=2029-12-31",
    );
  });

  it("en el primer día de la rejilla, la flecha hacia atrás no hace nada", () => {
    renderCalendar("2030-01-01");
    day(1).focus();
    press("ArrowLeft");
    press("ArrowLeft");
    expect(document.activeElement).toHaveAttribute(
      "href",
      "/appointments?date=2029-12-31",
    );
  });

  it("dice a quien usa lector de pantalla que se recorre con las flechas", () => {
    renderCalendar();
    expect(days()).toHaveAccessibleDescription(
      "Usa las flechas para moverte entre los días.",
    );
  });
});
