import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  daysAhead,
  draftsToSign,
  nextFreeSlots,
  nextPatient,
  practitionersToday,
  unconfirmedNextDay,
  upcomingDays,
  waitingGroup,
} from "./home-day";
import type { AppointmentStatus, DaySchedule, Schedule } from "./types";

const TODAY = "2030-01-15";
const cita = (
  time: string,
  status: AppointmentStatus,
  day = TODAY,
  practitionerId = "ana",
) => ({
  scheduledAt: `${day}T${time}:00+01:00`,
  status,
  durationMinutes: 30,
  practitionerId,
});

// De lunes a viernes, de 9 a 13. El 15 de enero de 2030 es martes.
const schedule: Schedule = {
  days: Array.from({ length: 7 }, (_, weekday): DaySchedule => ({
    weekday,
    slots: weekday < 5 ? [{ startTime: "09:00", endTime: "13:00" }] : [],
  })),
};
const person = (id: string) => ({
  id,
  label: id,
  firstName: "",
  lastName: "",
});

describe("a quién le toca", () => {
  it("primero quien está en consulta, luego quien espera y luego el siguiente", () => {
    const inside = cita("10:00", "in_consultation");
    const waiting = cita("09:30", "arrived");
    const later = cita("11:00", "arrived");
    const expected = cita("09:00", "scheduled");
    expect(nextPatient([expected, later, waiting, inside])).toBe(inside);
    expect(nextPatient([expected, later, waiting])).toBe(waiting);
    expect(nextPatient([cita("12:00", "confirmed"), expected])).toBe(expected);
  });

  it("con una consulta anterior sin cerrar, la última que se abrió", () => {
    const forgotten = cita("09:00", "in_consultation");
    const current = cita("10:00", "in_consultation");
    expect(nextPatient([current, forgotten])).toBe(current);
  });

  it("nadie si ya están atendidos, no vinieron o cancelaron", () => {
    expect(
      nextPatient([
        cita("09:00", "completed"),
        cita("10:00", "no_show"),
        cita("11:00", "cancelled"),
      ]),
    ).toBeNull();
  });
});

describe("la sala de espera", () => {
  it.each([
    ["scheduled", "expected"],
    ["confirmed", "expected"],
    ["arrived", "waiting"],
    ["in_consultation", "inside"],
    ["completed", "done"],
    ["cancelled", null],
    ["no_show", null],
  ] as const)("%s → %s", (status, group) => {
    expect(waitingGroup(status)).toBe(group);
  });
});

describe("las citas por confirmar", () => {
  it("son las del próximo día con citas, sin las canceladas", () => {
    expect(
      unconfirmedNextDay(
        [
          cita("09:00", "scheduled"),
          cita("09:00", "cancelled", "2030-01-16"),
          cita("09:00", "scheduled", "2030-01-17"),
          cita("10:00", "scheduled", "2030-01-17"),
          cita("11:00", "confirmed", "2030-01-17"),
          cita("09:00", "scheduled", "2030-01-18"),
        ],
        TODAY,
      ),
    ).toEqual({ dateKey: "2030-01-17", count: 2 });
  });

  it("ninguna si ese día están todas confirmadas", () => {
    expect(
      unconfirmedNextDay(
        [
          cita("09:00", "confirmed", "2030-01-16"),
          cita("09:00", "scheduled", "2030-01-17"),
        ],
        TODAY,
      ),
    ).toBeNull();
  });
});

describe("los próximos huecos", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T11:40:00+01:00`));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("cada uno dice de quién es, y la misma hora puede salir dos veces", () => {
    const next = nextFreeSlots(
      upcomingDays(TODAY),
      {
        appointments: [cita("12:00", "scheduled")],
        schedule,
        practitioners: [person("ana"), person("luis")],
      },
      30,
      6,
    );
    expect(next?.dateKey).toBe(TODAY);
    expect(next?.slots.map((s) => `${s.time} ${s.practitioner?.id}`)).toEqual([
      "12:00 luis",
      "12:30 ana",
      "12:30 luis",
    ]);
  });

  it("sin huecos hoy, los del siguiente día que tenga, aunque cambie el mes", () => {
    vi.setSystemTime(new Date("2030-01-31T14:00:00+01:00"));
    const next = nextFreeSlots(
      upcomingDays("2030-01-31"),
      { appointments: [], schedule, practitioners: null },
      30,
      2,
    );
    expect(next).toEqual({
      dateKey: "2030-02-01",
      slots: [
        { time: "09:00", practitioner: null },
        { time: "09:30", practitioner: null },
      ],
    });
  });
});

describe("los borradores que le toca firmar a cada uno", () => {
  const drafts = [
    { id: "suyo", authorUserId: "ana", practitionerUserId: "ana" },
    { id: "de-otro", authorUserId: "luis", practitionerUserId: "luis" },
    { id: "para-otro", authorUserId: "ana", practitionerUserId: "luis" },
    { id: "se-lo-escriben", authorUserId: "laura", practitionerUserId: "ana" },
    { id: "sin-responsable", authorUserId: "ana", practitionerUserId: null },
  ];
  const ids = (userId?: string) =>
    draftsToSign(drafts, userId).map((d) => d.id);

  // Inicio decía «4 borradores por firmar» a un administrador contando los de
  // todos, aunque solo los firma su responsable.
  it("no cuenta los de los demás", () => {
    expect(ids("ana")).toEqual(["suyo", "se-lo-escriben", "sin-responsable"]);
    expect(ids("luis")).toEqual(["de-otro", "para-otro"]);
    expect(ids("laura")).toEqual([]);
    expect(ids(undefined)).toEqual([]);
  });
});

describe("los próximos días", () => {
  const absence = {
    startTime: null,
    endTime: null,
    startsOn: "2030-01-17",
    endsOn: "2030-01-17",
  };

  it("cuántas citas hay cada uno y por qué no hay consulta", () => {
    const days = daysAhead(
      upcomingDays(TODAY),
      [
        cita("09:00", "completed"),
        cita("10:00", "cancelled"),
        cita("09:00", "scheduled", "2030-01-19"),
      ],
      {
        ...schedule,
        absences: [
          { ...absence, practitionerId: null, holiday: "San Antón" },
          {
            ...absence,
            practitionerId: "ana",
            startsOn: "2030-01-18",
            endsOn: "2030-01-18",
          },
        ],
      },
      ["ana"],
    );
    expect(days.map((d) => d.closed ?? d.count)).toEqual([
      1,
      0,
      "Festivo: San Antón",
      "Sin consulta",
      // Sábado, pero con una cita dada: se dice que está.
      1,
      "Cerrado",
      0,
    ]);
  });
});

describe("los profesionales hoy", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T09:00:00+01:00`));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("su horario, su primer hueco y cuántos lleva; y quién falta, hasta cuándo", () => {
    const [ana, luis, eva] = practitionersToday(
      [person("ana"), person("luis"), person("eva")],
      TODAY,
      [
        cita("09:00", "completed"),
        cita("09:30", "scheduled"),
        cita("10:00", "cancelled"),
      ],
      {
        ...schedule,
        absences: [
          {
            practitionerId: "luis",
            startsOn: "2030-01-10",
            endsOn: "2030-01-20",
            startTime: null,
            endTime: null,
          },
          {
            practitionerId: "eva",
            startsOn: TODAY,
            endsOn: TODAY,
            startTime: "09:00",
            endTime: "11:00",
          },
        ],
      },
      30,
    );
    expect(ana).toMatchObject({
      hours: "09:00 a 13:00",
      partialAbsence: null,
      firstSlot: "10:00",
      total: 2,
      done: 1,
    });
    expect(luis).toMatchObject({
      hours: null,
      absentUntil: "2030-01-20",
      firstSlot: null,
    });
    expect(eva).toMatchObject({
      hours: "09:00 a 13:00",
      partialAbsence: "ausente de 09:00 a 11:00",
      absentUntil: null,
      firstSlot: "11:00",
    });
  });
});
