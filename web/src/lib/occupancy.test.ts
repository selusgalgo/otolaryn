import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canBookAt,
  closedDayMessage,
  computeDayFreeSlots,
  computeDayOccupancy,
  practitionersFreeAt,
  type OccupancyAppointment,
} from "./occupancy";
import type { Absence, DaySchedule, Schedule } from "./types";

// «09:00-13:00 16:00-20:00» cada día indicado; el resto, cerrado.
function week(byWeekday: Record<number, string>): DaySchedule[] {
  return Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: (byWeekday[weekday]?.split(" ") ?? []).map((slot) => {
      const [startTime, endTime] = slot.split("-");
      return { startTime, endTime };
    }),
  }));
}
const SPLIT = "09:00-13:00 16:00-20:00";

// El 15 de enero de 2030 es martes. Ana solo pasa consulta los martes de 9 a
// 11; Luis sigue el horario de la clínica.
const TUESDAY = new Date(2030, 0, 15);
const WEDNESDAY = new Date(2030, 0, 16);
const SUNDAY = new Date(2030, 0, 20);

function schedule(absences: Partial<Absence>[] = []): Schedule {
  return {
    days: week({ 0: SPLIT, 1: SPLIT, 2: SPLIT, 3: SPLIT, 4: SPLIT }),
    practitioners: [
      { practitionerId: "ana", days: week({ 1: "09:00-11:00" }) },
    ],
    absences: absences.map((a) => ({
      practitionerId: null,
      startsOn: "2030-01-15",
      endsOn: "2030-01-15",
      startTime: null,
      endTime: null,
      ...a,
    })),
  };
}
const cita = (
  practitionerId: string,
  time: string,
  durationMinutes = 60,
): OccupancyAppointment => ({
  scheduledAt: `2030-01-15T${time}:00+01:00`,
  durationMinutes,
  status: "scheduled",
  practitionerId,
});

describe("horario por profesional", () => {
  it("solo ofrece las horas del suyo", () => {
    const free = (id: string, date = TUESDAY) =>
      computeDayFreeSlots(date, [], schedule(), 60, [id]);
    expect(free("ana")).toEqual(["09:00", "10:00", "11:00"]);
    expect(free("ana", WEDNESDAY)).toEqual([]);
    expect(free("luis")).toEqual([
      "09:00",
      "10:00",
      "11:00",
      "12:00",
      "13:00",
      "16:00",
      "17:00",
      "18:00",
      "19:00",
      "20:00",
    ]);
  });

  it("con «Todos» solo cuentan quienes pasan consulta", () => {
    const ids = ["ana", "luis"];
    const freeAt = (date: Date, time: string) =>
      practitionersFreeAt(date, time, 60, [], schedule(), ids);
    expect(freeAt(TUESDAY, "10:00")).toEqual(["ana", "luis"]);
    expect(freeAt(TUESDAY, "12:00")).toEqual(["luis"]);
    expect(freeAt(WEDNESDAY, "10:00")).toEqual(["luis"]);
    // Con Luis ocupado toda la mañana quedan las horas de Ana, no las demás.
    expect(
      computeDayFreeSlots(
        TUESDAY,
        [cita("luis", "09:00", 11 * 60)],
        schedule(),
        60,
        ids,
      ),
    ).toEqual(["09:00", "10:00", "11:00", "20:00"]);
  });

  it("la ocupación del día se mide contra sus horas, no las de la clínica", () => {
    const occupancy = (
      appointments: OccupancyAppointment[],
      date = TUESDAY,
      id = "ana",
    ) => computeDayOccupancy(date, appointments, schedule(), [id]);
    expect(occupancy([])).toBe("free");
    expect(occupancy([cita("ana", "09:00")])).toBe("partial");
    expect(occupancy([cita("ana", "09:00", 150)])).toBe("full");
    expect(occupancy([], WEDNESDAY)).toBe("closed");
    expect(occupancy([], WEDNESDAY, "luis")).toBe("free");
  });

  it("un turno por fechas manda sobre su horario solo esos días", () => {
    const withPeriod = (practitionerId: string | null): Schedule => ({
      ...schedule(),
      periods: [
        {
          practitionerId,
          startsOn: "2030-01-15",
          endsOn: "2030-01-15",
          days: week({ 1: "16:00-18:00" }),
        },
      ],
    });
    const free = (s: Schedule, id: string | undefined, date = TUESDAY) =>
      computeDayFreeSlots(date, [], s, 60, id ? [id] : undefined);
    expect(free(withPeriod("ana"), "ana")).toEqual(["16:00", "17:00", "18:00"]);
    // Fuera de esas fechas, el de siempre.
    const nextTuesday = new Date(2030, 0, 22);
    expect(free(withPeriod("ana"), "ana", nextTuesday)).toEqual([
      "09:00",
      "10:00",
      "11:00",
    ]);
    // No afecta a los demás.
    expect(free(withPeriod("ana"), "luis")).toContain("09:00");
    // Lo que recibe un profesional: su turno, sin su id.
    expect(free(withPeriod(null), undefined)).toEqual([
      "16:00",
      "17:00",
      "18:00",
    ]);
  });

  it("un día libre de alguien no resta hueco al día de los demás", () => {
    expect(
      computeDayOccupancy(
        WEDNESDAY,
        [
          {
            ...cita("luis", "09:00", 11 * 60 + 30),
            scheduledAt: "2030-01-16T09:00:00+01:00",
          },
        ],
        schedule(),
        ["ana", "luis"],
      ),
    ).toBe("full");
  });
});

describe("ausencias", () => {
  it("un cierre de la clínica cierra el día a todos", () => {
    const closed = schedule([{}]);
    expect(computeDayOccupancy(TUESDAY, [], closed, ["ana", "luis"])).toBe(
      "closed",
    );
    expect(computeDayOccupancy(TUESDAY, [], closed)).toBe("closed");
    expect(computeDayFreeSlots(TUESDAY, [], closed, 60, ["luis"])).toEqual([]);
    expect(computeDayOccupancy(WEDNESDAY, [], closed, ["luis"])).toBe("free");
  });

  it("unas vacaciones solo afectan a su profesional, del primer al último día", () => {
    const away = schedule([
      {
        practitionerId: "luis",
        startsOn: "2030-01-15",
        endsOn: "2030-01-16",
      },
    ]);
    const occupancy = (date: Date, id: string) =>
      computeDayOccupancy(date, [], away, [id]);
    expect(occupancy(TUESDAY, "luis")).toBe("closed");
    expect(occupancy(WEDNESDAY, "luis")).toBe("closed");
    expect(occupancy(new Date(2030, 0, 17), "luis")).toBe("free");
    expect(occupancy(TUESDAY, "ana")).toBe("free");
  });

  it("una ausencia de horas quita solo las citas que se solapan con ella", () => {
    const morning = schedule([
      { practitionerId: "luis", startTime: "10:30", endTime: "12:00" },
    ]);
    expect(
      computeDayFreeSlots(TUESDAY, [], morning, 60, ["luis"]).slice(0, 3),
    ).toEqual(["09:00", "12:00", "13:00"]);
    const at = (time: string) =>
      canBookAt(TUESDAY, time, 60, [], morning, "luis");
    expect(at("09:30")).toBe(true);
    expect(at("09:45")).toBe(false);
    expect(at("12:00")).toBe(true);
  });

  it("quien se va antes del cierre no atiende a la hora de cierre", () => {
    const leaves = schedule([
      { practitionerId: "luis", startTime: "12:00", endTime: "13:00" },
    ]);
    expect(canBookAt(TUESDAY, "13:00", 30, [], leaves, "luis")).toBe(false);
    expect(canBookAt(TUESDAY, "13:00", 30, [], schedule(), "luis")).toBe(true);
    expect(
      computeDayFreeSlots(TUESDAY, [], leaves, 60, ["luis"]),
    ).not.toContain("13:00");
  });

  it("las horas de ausencia no cuentan como ocupadas ni como libres", () => {
    const afternoonOff = schedule([
      { practitionerId: "luis", startTime: "16:00", endTime: "20:00" },
    ]);
    const occupancy = (appointments: OccupancyAppointment[]) =>
      computeDayOccupancy(TUESDAY, appointments, afternoonOff, ["luis"]);
    expect(occupancy([])).toBe("free");
    expect(occupancy([cita("luis", "09:00", 120)])).toBe("partial");
    expect(occupancy([cita("luis", "09:00", 270)])).toBe("full");
  });
});

// Fase 4 · el color de hoy tiene que decir lo mismo que «Horas libres»: solo
// cuenta lo que queda del día, no las horas que ya han pasado.
describe("hoy", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const at = (time: string) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`2030-01-15T${time}:00+01:00`));
  };

  // Revisión de UX (bloque A5): salía "full" («Completo», en rojo) cada tarde
  // al cerrar, con la agenda medio vacía.
  it("pasada la hora de cierre ya no queda hueco: la jornada ha terminado, no está completa", () => {
    at("21:00");
    expect(computeDayFreeSlots(TUESDAY, [], schedule(), 30, ["luis"])).toEqual(
      [],
    );
    expect(computeDayOccupancy(TUESDAY, [], schedule(), ["luis"])).toBe(
      "ended",
    );
    expect(
      computeDayOccupancy(TUESDAY, [cita("luis", "09:00", 30)], schedule(), [
        "luis",
      ]),
    ).toBe("ended");
  });

  it("antes del cierre, un día lleno sigue siendo «Completo»", () => {
    at("08:00");
    const lleno = [cita("luis", "08:00", 480), cita("luis", "16:00", 300)];
    expect(computeDayOccupancy(TUESDAY, lleno, schedule(), ["luis"])).toBe(
      "full",
    );
  });

  it("mañana no ha terminado aunque hoy sí", () => {
    at("21:00");
    expect(computeDayOccupancy(WEDNESDAY, [], schedule(), ["luis"])).toBe(
      "free",
    );
  });

  it("con la mañana pasada, la tarde libre es poco hueco si se llena", () => {
    at("13:30");
    // Mañana vacía (ya pasada) y tarde con tres de sus cuatro horas ocupadas.
    const tarde = [cita("luis", "16:00", 180)];
    expect(computeDayOccupancy(TUESDAY, tarde, schedule(), ["luis"])).toBe(
      "partial",
    );
    expect(computeDayOccupancy(TUESDAY, [], schedule(), ["luis"])).toBe("free");
  });

  it("lo que ya pasó no cierra el día: lo da por terminado", () => {
    at("21:00");
    expect(computeDayOccupancy(TUESDAY, [], schedule(), ["ana"])).toBe("ended");
    expect(computeDayOccupancy(TUESDAY, [], schedule([{}]), ["luis"])).toBe(
      "closed",
    );
  });
});

describe("closedDayMessage", () => {
  it("distingue si cierra la clínica o libra el profesional", () => {
    const s = schedule();
    expect(closedDayMessage(SUNDAY, s, ["ana"])).toBe(
      "La clínica no atiende este día",
    );
    expect(closedDayMessage(WEDNESDAY, s, ["ana"])).toBe(
      "Este profesional no pasa consulta este día",
    );
    expect(closedDayMessage(WEDNESDAY, s, ["ana", "otra"])).toBe(
      "Ningún profesional pasa consulta este día",
    );
    expect(closedDayMessage(WEDNESDAY, s)).toBe("No hay consulta este día");
  });

  it("un festivo dice cuál es", () => {
    const s = schedule([{ holiday: "Natividad del Señor" }]);
    expect(computeDayOccupancy(TUESDAY, [], s, ["luis"])).toBe("closed");
    expect(closedDayMessage(TUESDAY, s, ["luis"])).toBe(
      "Festivo: Natividad del Señor",
    );
    expect(closedDayMessage(TUESDAY, s)).toBe("Festivo: Natividad del Señor");
  });
});
