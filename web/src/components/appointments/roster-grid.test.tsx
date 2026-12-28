import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MySchedule } from "@/components/account/my-schedule";
import type { Roster, RosterPractitionerDay } from "@/lib/types";
import { weekIndex, weeksOf } from "@/lib/roster";
import { RosterGrid, RosterMonthNav, RosterWeekNav } from "./roster-grid";

// Enero de 2027 empieza en viernes. Ana trabaja de mañanas, salvo un turno de
// tardes el día 5; Luis tiene vacaciones el 4. El 6 es festivo.
const dates = Array.from(
  { length: 31 },
  (_, i) => `2027-01-${String(i + 1).padStart(2, "0")}`,
);
const day = (
  date: string,
  slots: [string, string][],
  extra: Partial<RosterPractitionerDay> = {},
): RosterPractitionerDay => ({
  date,
  slots: slots.map(([startTime, endTime]) => ({ startTime, endTime })),
  period: false,
  absences: [],
  ...extra,
});
const roster: Roster = {
  month: "2027-01",
  days: dates.map((date) => ({
    date,
    closures:
      date === "2027-01-06"
        ? [{ startTime: null, endTime: null, holiday: "Reyes" }]
        : [],
  })),
  practitioners: [
    {
      practitionerId: "ana",
      firstName: "Ana",
      lastName: "Pérez",
      honorific: "Dra.",
      days: dates.map((date) =>
        date === "2027-01-05"
          ? day(date, [["16:00", "20:00"]], { period: true })
          : day(date, [["09:00", "14:00"]]),
      ),
    },
    {
      practitionerId: "luis",
      firstName: "Luis",
      lastName: "Gómez",
      honorific: null,
      days: dates.map((date) =>
        day(date, [["16:00", "20:00"]], {
          absences:
            date === "2027-01-04" ? [{ startTime: null, endTime: null }] : [],
        }),
      ),
    },
  ],
};

describe("cuadrante del mes", () => {
  it("una fila por profesional, con lo que hace cada día en palabras", () => {
    render(<RosterGrid roster={roster} todayKey="2027-01-04" />);
    const table = screen.getByRole("table", {
      name: /Cuadrante de Enero 2027/,
    });
    const ana = within(table).getByRole("row", { name: /Dra\. Ana Pérez/ });
    expect(ana).toHaveTextContent(
      "martes, 5 de enero: Tarde de 16:00 a 20:00 · Turno por fechas",
    );
    expect(ana).toHaveTextContent("miércoles, 6 de enero: Festivo: Reyes");
    const luis = within(table).getByRole("row", { name: /Dr\. Luis Gómez/ });
    expect(luis).toHaveTextContent(
      "lunes, 4 de enero: Tarde de 16:00 a 20:00 · Ausente todo el día",
    );
    // Una columna por día, además de la del nombre.
    expect(within(ana).getAllByRole("cell")).toHaveLength(31);
  });

  it("el texto oculto de cada día no se sale de la caja que desplaza en el móvil", () => {
    // El texto para el lector de pantalla va en posición absoluta: si la caja
    // que desplaza la tabla no está posicionada, ese texto se sale de ella y
    // toda la página se mueve de lado en el móvil.
    render(<RosterGrid roster={roster} todayKey="2027-01-04" />);
    const scroller = screen.getByRole("table").parentElement;
    expect(scroller).toHaveClass("overflow-x-auto", "relative");
  });

  it("sin profesionales lo dice en vez de enseñar una tabla vacía", () => {
    render(
      <RosterGrid
        roster={{ ...roster, practitioners: [] }}
        todayKey="2027-01-04"
      />,
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText(/no hay profesionales/)).toBeInTheDocument();
  });

  it("pasa de mes por enlaces, también de un año a otro", () => {
    render(<RosterMonthNav month="2027-01" basePath="/appointments/roster" />);
    expect(screen.getByRole("link", { name: "Mes anterior" })).toHaveAttribute(
      "href",
      "/appointments/roster?month=2026-12",
    );
    expect(screen.getByRole("link", { name: "Mes siguiente" })).toHaveAttribute(
      "href",
      "/appointments/roster?month=2027-02",
    );
  });
});

describe("cuadrante por semanas (móvil)", () => {
  const weeks = weeksOf(dates);

  it("parte el mes de lunes a domingo", () => {
    // Enero de 2027: del 1 (viernes) al 3, tres semanas enteras y del 25 al 31.
    expect(weeks.map((week) => [week[0].slice(8), week.length])).toEqual([
      ["01", 3],
      ["04", 7],
      ["11", 7],
      ["18", 7],
      ["25", 7],
    ]);
  });

  it("abre por la semana de hoy y, en otro mes, por la primera", () => {
    expect(weekIndex(weeks, undefined, "2027-01-20")).toBe(3);
    expect(weekIndex(weeks, undefined, "2026-12-28")).toBe(0);
    expect(weekIndex(weeks, "2", "2027-01-20")).toBe(1);
    expect(weekIndex(weeks, "last", "2027-01-20")).toBe(4);
    expect(weekIndex(weeks, "99", "2027-01-20")).toBe(3);
  });

  it("enseña solo los días de esa semana", () => {
    render(
      <RosterGrid roster={roster} todayKey="2027-01-04" dates={weeks[1]} />,
    );
    const ana = screen.getByRole("row", { name: /Dra\. Ana Pérez/ });
    expect(within(ana).getAllByRole("cell")).toHaveLength(7);
    expect(ana).toHaveTextContent("lunes, 4 de enero");
    expect(ana).not.toHaveTextContent("lunes, 11 de enero");
  });

  it.each([
    [0, "?month=2026-12&week=last", "?month=2027-01&week=2"],
    [4, "?month=2027-01&week=4", "?month=2027-02&week=1"],
  ])("la semana %i enlaza con las de al lado", (index, before, after) => {
    render(
      <RosterWeekNav month="2027-01" weeks={weeks} index={index} basePath="" />,
    );
    expect(
      screen.getByRole("link", { name: "Semana anterior" }),
    ).toHaveAttribute("href", before);
    expect(
      screen.getByRole("link", { name: "Semana siguiente" }),
    ).toHaveAttribute("href", after);
  });
});

describe("Mi horario", () => {
  it("pone cada día en su día de la semana y marca hoy", () => {
    render(
      <MySchedule
        roster={{ ...roster, practitioners: [roster.practitioners[0]] }}
        todayKey="2027-01-05"
      />,
    );
    const month = screen.getByRole("list", {
      name: "Mi horario de Enero 2027",
    });
    const items = within(month).getAllByRole("listitem", { hidden: true });
    // El 1 de enero de 2027 es viernes: cuatro huecos antes.
    expect(items).toHaveLength(4 + 31);
    expect(items[4]).toHaveTextContent("viernes, 1 de enero");
    const today = items.find(
      (item) => item.getAttribute("aria-current") === "date",
    );
    expect(today).toHaveTextContent(
      "Tarde de 16:00 a 20:00 · Turno por fechas",
    );
    expect(
      screen.getByText(/Lo organiza la administración de la clínica/),
    ).toBeInTheDocument();
  });
});
