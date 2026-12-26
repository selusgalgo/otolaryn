import { describe, expect, it } from "vitest";
import type { DaySchedule } from "@/lib/types";
import { hoursOutsideClinic, sameWeek, weekSummary } from "./schedule-summary";

const week = (open: Record<number, [string, string][]>): DaySchedule[] =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: (open[weekday] ?? []).map(([startTime, endTime]) => ({
      startTime,
      endTime,
    })),
  }));
const am: [string, string] = ["09:00", "13:00"];
const pm: [string, string] = ["16:00", "20:00"];

describe("weekSummary", () => {
  it("junta los días con las mismas horas", () => {
    expect(weekSummary(week({ 0: [am], 1: [am], 2: [am], 3: [am] }))).toBe(
      "lunes a jueves, de 09:00 a 13:00",
    );
    expect(
      weekSummary(week({ 0: [pm, am], 1: [am], 2: [am, pm], 4: [am] })),
    ).toBe(
      "lunes y miércoles, de 09:00 a 13:00 y de 16:00 a 20:00; martes y viernes, de 09:00 a 13:00",
    );
  });

  it("dos semanas son iguales aunque los tramos vengan en otro orden", () => {
    expect(sameWeek(week({ 0: [pm, am] }), week({ 0: [am, pm] }))).toBe(true);
    expect(sameWeek(week({ 0: [am] }), week({ 1: [am] }))).toBe(false);
  });
});

describe("hoursOutsideClinic", () => {
  const clinic = week({ 0: [["10:00", "13:00"], pm], 1: [am] });
  it("solo los trozos en que la clínica no abre", () => {
    expect(
      hoursOutsideClinic(week({ 0: [["09:00", "21:00"]], 1: [am] }), clinic),
    ).toEqual([
      {
        weekday: 0,
        slots: [
          { startTime: "09:00", endTime: "10:00" },
          { startTime: "13:00", endTime: "16:00" },
          { startTime: "20:00", endTime: "21:00" },
        ],
      },
    ]);
  });
  it("un día que la clínica cierra cuenta entero, y dos tramos seguidos como uno", () => {
    expect(hoursOutsideClinic(week({ 2: [am] }), clinic)).toEqual(
      week({ 2: [am] }).filter((d) => d.weekday === 2),
    );
    expect(
      hoursOutsideClinic(
        week({ 0: [am] }),
        week({
          0: [
            ["09:00", "11:00"],
            ["11:00", "13:00"],
          ],
        }),
      ),
    ).toEqual([]);
  });
});
