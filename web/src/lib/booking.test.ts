import { describe, expect, it } from "vitest";
import {
  bookingCalendarIds,
  monthDaysFrom,
  nextMonthKey,
  typeRoster,
} from "./booking";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AppointmentType } from "@/lib/types";

const practitioners: PractitionerOption[] = [
  { id: "ana", label: "Dra. Ana Pérez", firstName: "Ana", lastName: "Pérez" },
  { id: "luis", label: "Dr. Luis Gil", firstName: "Luis", lastName: "Gil" },
];
const type = (practitionerIds: string[]) =>
  ({
    id: "t1",
    name: "Revisión",
    durationMinutes: 15,
    practitionerIds,
  }) as AppointmentType;

describe("entre quiénes se busca hueco", () => {
  it("con un tipo, solo quien lo atiende; sin nadie marcado, cualquiera", () => {
    expect(typeRoster(practitioners, type(["luis"]))).toEqual([
      practitioners[1],
    ]);
    expect(typeRoster(practitioners, type([]))).toEqual(practitioners);
    expect(typeRoster(practitioners)).toEqual(practitioners);
    expect(typeRoster(null, type(["luis"]))).toBeNull();
  });

  it("el filtrado manda; con «Todos», los que atienden el tipo; un profesional, la suya", () => {
    expect(bookingCalendarIds(practitioners, "ana", type(["luis"]))).toEqual([
      "ana",
    ]);
    expect(
      bookingCalendarIds(practitioners, undefined, type(["luis"])),
    ).toEqual(["luis"]);
    expect(bookingCalendarIds(practitioners)).toEqual(["ana", "luis"]);
    expect(bookingCalendarIds(null)).toBeUndefined();
  });
});

describe("los días en los que buscar el siguiente hueco", () => {
  it("lo que queda del mes desde un día, él incluido", () => {
    expect(monthDaysFrom("2030-01", "2030-01-29")).toEqual([
      "2030-01-29",
      "2030-01-30",
      "2030-01-31",
    ]);
    expect(monthDaysFrom("2030-02", "2030-01-29")).toHaveLength(28);
    expect(monthDaysFrom("2028-02", "2028-02-28")).toEqual([
      "2028-02-28",
      "2028-02-29",
    ]);
  });

  it("el mes siguiente, también al cambiar de año", () => {
    expect(nextMonthKey("2030-01")).toBe("2030-02");
    expect(nextMonthKey("2030-12")).toBe("2031-01");
  });
});
