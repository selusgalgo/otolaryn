import { describe, expect, it } from "vitest";
import {
  buildPatientHistory,
  historyHref,
  historyVisibility,
  parseHistoryFilter,
  type HistoryRow,
} from "./patient-history";
import type { Appointment, ClinicalEntry, Paginated } from "./types";

const entry = (id: string, visitDate: string, appointmentId?: string) =>
  ({
    id,
    visitDate,
    appointmentId: appointmentId ?? null,
    status: "firmada",
  }) as ClinicalEntry;

const appt = (id: string, scheduledAt: string, status = "completed") =>
  ({ id, scheduledAt, status }) as Appointment;

const page = <T>(data: T[], extra: Partial<Paginated<T>> = {}) => ({
  data,
  total: data.length,
  page: 1,
  pageSize: 50,
  ...extra,
});

const ids = (history: ReturnType<typeof buildPatientHistory>) =>
  history.items.map(
    (i) => (i.kind === "consulta" ? i.entry : i.appointment).id,
  );

describe("buildPatientHistory", () => {
  it("junta consultas y citas de lo más reciente a lo más antiguo", () => {
    const history = buildPatientHistory({
      entries: page([
        entry("c2", "2026-12-20T10:00:00Z"),
        entry("c1", "2026-10-01T10:00:00Z"),
      ]),
      appointments: {
        upcoming: page<Appointment>([]),
        past: page([appt("falta", "2026-11-05T10:00:00Z", "no_show")]),
      },
    });
    expect(ids(history)).toEqual(["c2", "falta", "c1"]);
  });

  // Las citas atendidas salían dos veces: en «Consultas» y en «Citas».
  it("la cita de una consulta va en su misma línea, también si aún no ha llegado su hora", () => {
    const history = buildPatientHistory({
      entries: page([
        entry("c2", "2026-12-28T09:00:00Z", "a2"),
        entry("c1", "2026-12-20T10:00:00Z", "a1"),
      ]),
      appointments: {
        upcoming: page([
          appt("a2", "2026-12-28T22:50:00Z", "in_consultation"),
          appt("a3", "2027-01-10T10:00:00Z", "scheduled"),
        ]),
        past: page([appt("a1", "2026-12-20T09:30:00Z")]),
      },
    });
    expect(ids(history)).toEqual(["c2", "c1"]);
    expect(
      history.items.map((i) => i.kind === "consulta" && i.appointment?.id),
    ).toEqual(["a2", "a1"]);
    expect(history.upcoming.map((a) => a.id)).toEqual(["a3"]);
  });

  it("la terminada antes de su hora ya no es una próxima cita", () => {
    const history = buildPatientHistory({
      entries: page<ClinicalEntry>([]),
      appointments: {
        upcoming: page([
          appt("hecha", "2027-01-01T10:00:00Z", "completed"),
          appt("prox", "2027-01-02T10:00:00Z", "scheduled"),
        ]),
        past: page([appt("vieja", "2026-01-01T10:00:00Z")]),
      },
    });
    expect(ids(history)).toEqual(["hecha", "vieja"]);
    expect(history.upcoming.map((a) => a.id)).toEqual(["prox"]);
  });

  it("con varias páginas, cada cita sale en una sola y no se pierde ninguna", () => {
    const appointments = {
      upcoming: page([appt("prox", "2027-01-02T10:00:00Z", "scheduled")]),
      past: page([
        appt("a5", "2026-12-25T10:00:00Z", "no_show"),
        // Entre la última consulta de la página 1 y la primera de la 2.
        appt("a4", "2026-09-15T10:00:00Z", "no_show"),
        appt("de-c2", "2026-10-01T09:00:00Z"),
        appt("a1", "2026-01-01T10:00:00Z", "cancelled"),
      ]),
    };
    const c2 = entry("c2", "2026-10-01T10:00:00Z", "de-c2");
    const first = buildPatientHistory({
      entries: page([entry("c3", "2026-12-20T10:00:00Z"), c2], {
        total: 3,
        pageSize: 2,
      }),
      appointments,
    });
    const second = buildPatientHistory({
      entries: page([entry("c1", "2026-06-01T10:00:00Z")], {
        total: 3,
        page: 2,
        pageSize: 2,
      }),
      appointments,
      after: c2,
    });
    expect(ids(first)).toEqual(["a5", "c3", "c2"]);
    expect(ids(second)).toEqual(["a4", "c1", "a1"]);
    expect(first.upcoming).toHaveLength(1);
    expect(second.upcoming).toHaveLength(0);
  });

  it("sin acceso a la Agenda, solo las consultas", () => {
    const history = buildPatientHistory({
      entries: page([entry("c1", "2026-10-01T10:00:00Z", "a1")]),
      appointments: null,
    });
    expect(ids(history)).toEqual(["c1"]);
    expect(history.upcoming).toEqual([]);
  });
});

// Revisión de UX (bloque B1): veinte citas casi iguales enterraban las
// consultas y lo que venía debajo.
describe("qué se enseña de la historia", () => {
  const consulta = (hasAppointment = false): HistoryRow => ({
    kind: "consulta",
    hasAppointment,
  });
  const cita: HistoryRow = { kind: "cita", hasAppointment: true };
  const shown = (visible: boolean[]) => visible.filter(Boolean).length;

  it("«Consultas» deja solo las consultas", () => {
    const { visible, foldable } = historyVisibility(
      [consulta(), cita, consulta(true), cita],
      "consultas",
      false,
    );
    expect(visible).toEqual([true, false, true, false]);
    expect(foldable).toBe(0);
  });

  it("«Citas» deja las citas y las consultas que salieron de una", () => {
    const { visible } = historyVisibility(
      [consulta(), cita, consulta(true)],
      "citas",
      false,
    );
    expect(visible).toEqual([false, true, true]);
  });

  it("«Todo» enseña todas las consultas y pliega las citas a partir de la cuarta", () => {
    const rows = [cita, consulta(), cita, cita, cita, consulta(), cita, cita];
    const folded = historyVisibility(rows, "all", false);
    expect(folded.visible).toEqual([
      true,
      true,
      true,
      true,
      false,
      true,
      false,
      false,
    ]);
    expect(folded.foldable).toBe(3);

    const open = historyVisibility(rows, "all", true);
    expect(shown(open.visible)).toBe(rows.length);
    expect(open.foldable).toBe(3);
  });

  it("por una sola cita de más no pliega nada", () => {
    const { visible, foldable } = historyVisibility(
      [cita, cita, cita, cita],
      "all",
      false,
    );
    expect(shown(visible)).toBe(4);
    expect(foldable).toBe(0);
  });

  it("el filtro de la dirección: lo que no conoce es «Todo»", () => {
    expect(parseHistoryFilter("consultas")).toBe("consultas");
    expect(parseHistoryFilter("citas")).toBe("citas");
    expect(parseHistoryFilter("otra")).toBe("all");
    expect(parseHistoryFilter(undefined)).toBe("all");
  });

  it("las páginas conservan el filtro", () => {
    expect(historyHref("p1", 2, "all")).toBe(
      "/patients/p1?entriesPage=2#historia",
    );
    expect(historyHref("p1", 2, "consultas")).toBe(
      "/patients/p1?entriesPage=2&historia=consultas#historia",
    );
    expect(historyHref("p1", 1, "all")).toBe("/patients/p1#historia");
  });
});
