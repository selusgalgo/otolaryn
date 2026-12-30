import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BusyHoursCard, BusyHoursSkeleton } from "./busy-hours-card";

const data = {
  total: 40,
  hours: [
    { hour: 9, count: 8 },
    { hour: 10, count: 20 },
    { hour: 11, count: 12 },
  ],
  peak: { hour: 10, count: 20, weekdays: [2, 4] },
};

describe("Horas con más citas", () => {
  it("dice qué cuenta y de cuándo, la hora punta y una barra por hora", () => {
    const { container } = render(<BusyHoursCard data={data} />);
    expect(
      screen.getByText("Citas por hora de inicio, últimas 8 semanas"),
    ).toBeVisible();
    expect(
      screen.getByText("de 10:00 a 11:00, sobre todo los martes y los jueves"),
    ).toBeVisible();
    const bars = within(
      screen.getByRole("list", { name: "Citas por hora de inicio" }),
    ).getAllByRole("listitem");
    expect(bars.map((bar) => bar.textContent)).toEqual([
      "9:00, 8 citas9",
      "10:00, 20 citas10",
      "11:00, 12 citas11",
    ]);
    // Solo la más alta va resaltada.
    expect(container.querySelectorAll("[data-peak]")).toHaveLength(1);
    expect(screen.queryByText(/Solo cuentan tus citas/)).toBeNull();
    expect(screen.queryByText(/WhatsApp/)).toBeNull();
  });

  it("con muchas horas rotula una sí y otra no, sin quitarle la hora a ninguna barra", () => {
    const hours = Array.from({ length: 12 }, (_, i) => ({
      hour: 8 + i,
      count: i === 2 ? 20 : 2,
    }));
    render(
      <BusyHoursCard
        data={{
          total: 42,
          hours,
          peak: { hour: 10, count: 20, weekdays: [] },
        }}
      />,
    );
    const bars = within(
      screen.getByRole("list", { name: "Citas por hora de inicio" }),
    ).getAllByRole("listitem");
    // La hora punta lleva siempre su número, y desde ella una sí y otra no.
    expect(bars[2]).toHaveTextContent(/^10:00, 20 citas10$/);
    expect(bars[0]).toHaveTextContent(/^8:00, 2 citas8$/);
    // La de las 9 no lleva número debajo, pero sigue diciendo su hora.
    expect(bars[1].textContent).toBe("9:00, 2 citas\u00a0");
    expect(bars[3].textContent).toBe("11:00, 2 citas\u00a0");
  });

  it("con pocas citas lo dice en vez de dibujar un patrón", () => {
    render(
      <BusyHoursCard
        data={{ total: 3, hours: [{ hour: 10, count: 3 }], peak: null }}
      />,
    );
    expect(
      screen.getByText("Aún hay pocas citas para mostrar un patrón"),
    ).toBeVisible();
    expect(screen.queryByRole("list")).toBeNull();
    expect(
      screen.getByText("Citas por hora de inicio, últimas 8 semanas"),
    ).toBeVisible();
  });

  it("a quien pasa consulta le dice que son solo sus citas", () => {
    render(<BusyHoursCard data={data} own />);
    expect(screen.getByText(/Solo cuentan tus citas/)).toBeVisible();
  });

  it("las reservas por WhatsApp con la clínica cerrada, solo si hay alguna", () => {
    const { rerender } = render(
      <BusyHoursCard data={data} closedBookings={3} />,
    );
    expect(
      screen.getByText(
        /reservas por WhatsApp hechas con la clínica cerrada, últimas 8 semanas/,
      ),
    ).toHaveTextContent(/^3 reservas/);
    rerender(<BusyHoursCard data={data} closedBookings={1} />);
    expect(
      screen.getByText(/reserva por WhatsApp hecha con la clínica cerrada/),
    ).toHaveTextContent(/^1 reserva /);
  });

  it("mientras carga, un hueco con su aviso", () => {
    render(<BusyHoursSkeleton />);
    expect(screen.getByRole("status")).toHaveTextContent(/Cargando/);
    expect(screen.getByText("Horas con más citas")).toBeVisible();
  });
});
