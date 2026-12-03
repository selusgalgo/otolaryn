import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgendaToolbar } from "./agenda-toolbar";
import { MonthNewAppointmentButton } from "./month-new-appointment-button";
import type { Schedule } from "@/lib/types";

let search = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/actions/agenda-view", () => ({ saveAgendaView: vi.fn() }));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: (props: {
    defaultDate?: string;
    listDayFreeSlots?: boolean;
    defaultPractitionerId?: string;
  }) => (
    <div
      data-testid="nueva-cita"
      data-date={props.defaultDate}
      data-list-day={String(props.listDayFreeSlots)}
      data-practitioner={props.defaultPractitionerId}
    />
  ),
}));

// Hoy es el martes 15 de enero de 2030; sábados y domingos cerrado.
const todayKey = "2030-01-15";
const schedule = {
  days: [0, 1, 2, 3, 4].map((weekday) => ({
    weekday,
    slots: [{ startTime: "09:00", endTime: "18:00" }],
  })),
} as Schedule;

describe("cabecera de la Agenda en Mes", () => {
  it("las flechas y el selector de vista parten del día activo de la URL", () => {
    search = "view=month&date=2030-01-22&practitionerId=doc";
    render(
      <AgendaToolbar view="month" todayKey={todayKey} practitionerId="doc" />,
    );
    const next = screen
      .getByRole("link", { name: "Mes siguiente" })
      .getAttribute("href")!;
    expect(next).toContain("date=2030-02-22");
    expect(next).toContain("practitionerId=doc");
    expect(
      screen.getByRole("link", { name: "Hoy" }).getAttribute("href"),
    ).toContain("date=2030-01-15");
    expect(screen.getByLabelText("Ir a la fecha")).toHaveValue("2030-01-22");
  });

  it("sin ?date= usa hoy en el mes actual", () => {
    search = "view=month";
    render(<AgendaToolbar view="month" todayKey={todayKey} />);
    expect(screen.getByLabelText("Ir a la fecha")).toHaveValue("2030-01-15");
  });
});

describe("«Nueva cita» de la cabecera en Mes", () => {
  it("usa el día activo y sus horas libres", () => {
    search = "view=month&date=2030-01-22";
    render(
      <MonthNewAppointmentButton
        todayKey={todayKey}
        schedule={schedule}
        practitionerId="doc"
      />,
    );
    const dialog = screen.getByTestId("nueva-cita");
    expect(dialog).toHaveAttribute("data-date", "2030-01-22");
    expect(dialog).toHaveAttribute("data-list-day", "true");
    expect(dialog).toHaveAttribute("data-practitioner", "doc");
  });

  it("en un día cerrado se abre sin fecha", () => {
    search = "view=month&date=2030-01-19";
    render(
      <MonthNewAppointmentButton todayKey={todayKey} schedule={schedule} />,
    );
    const dialog = screen.getByTestId("nueva-cita");
    expect(dialog).not.toHaveAttribute("data-date");
    expect(dialog).toHaveAttribute("data-list-day", "false");
  });
});
