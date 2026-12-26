import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgendaCalendar } from "./agenda-calendar";
import type { CalendarAppointment } from "@/lib/actions/appointments";
import type { DaySchedule, Schedule } from "@/lib/types";

vi.mock("@/lib/actions/appointments", () => ({
  getMonthAppointmentsAction: vi.fn(() => Promise.resolve([])),
  setAppointmentStatusAction: vi.fn(() => Promise.resolve({ success: true })),
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: () => null,
}));
vi.mock("@/components/appointments/start-consultation-button", () => ({
  StartConsultationButton: () => null,
}));

// Enero de 2030: el 15 es martes. De lunes a viernes, de 9 a 13.
const schedule: Schedule = {
  days: Array.from({ length: 7 }, (_, weekday): DaySchedule => ({
    weekday,
    slots: weekday < 5 ? [{ startTime: "09:00", endTime: "13:00" }] : [],
  })),
};

const cita = (
  id: string,
  day: string,
  extra: Partial<CalendarAppointment> = {},
): CalendarAppointment => ({
  id,
  scheduledAt: `2030-01-${day}T09:00:00+01:00`,
  durationMinutes: 30,
  status: "scheduled",
  patientId: `p${id}`,
  patientName: `Paciente ${id}`,
  practitionerId: "ana",
  practitionerName: "Ana Pérez",
  practitionerHonorific: "Dra.",
  notes: null,
  ...extra,
});

function renderInicio(appointments: CalendarAppointment[]) {
  render(
    <AgendaCalendar
      initialYear={2030}
      initialMonth={0}
      initialAppointments={appointments}
      schedule={schedule}
    />,
  );
}

const dayButton = (day: number) =>
  screen.getByRole("button", { name: new RegExp(`${day} de enero de 2030`) });

function at(time: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`2030-01-15T${time}:00+01:00`));
}

describe("Inicio", () => {
  beforeEach(() => at("10:00"));
  afterEach(() => {
    vi.useRealTimers();
  });

  it("cada cita dice quién atiende y el motivo", () => {
    renderInicio([
      cita("1", "15", { notes: "  Revisión de oído  " }),
      cita("2", "15", {
        scheduledAt: "2030-01-15T10:00:00+01:00",
        practitionerId: null,
        practitionerName: null,
        practitionerHonorific: null,
      }),
    ]);
    expect(screen.getByText("Dra. Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("Motivo: Revisión de oído")).toBeInTheDocument();
    expect(screen.getByText("Sin profesional asignado")).toBeInTheDocument();
    expect(screen.getAllByText(/Motivo:/)).toHaveLength(1);
  });

  // jsdom no maqueta: se comprueba la anchura mínima del nombre. Sin ella, en
  // el móvil un botón corto («Ver consulta») cabía en la misma línea y
  // estrujaba el nombre hasta pisarlo con la hora.
  it("el nombre no se estrecha para meter la hora y el botón en la misma línea", () => {
    renderInicio([cita("1", "15")]);
    const nameColumn = screen.getByRole("link", {
      name: "Paciente 1",
    }).parentElement;
    expect(nameColumn).toHaveClass("min-w-40", "flex-1");
    expect(nameColumn).not.toHaveClass("min-w-0");
  });

  it("un clic en «Ha llegado» cambia el estado de la cita", async () => {
    renderInicio([cita("1", "15")]);
    const group = screen.getByRole("group", {
      name: "Cambiar el estado de la cita de Paciente 1",
    });
    fireEvent.click(within(group).getByRole("button", { name: "Ha llegado" }));
    const nextSteps = () =>
      within(
        screen.getByRole("group", {
          name: "Cambiar el estado de la cita de Paciente 1",
        }),
      )
        .getAllByRole("button")
        .map((b) => b.textContent);
    await waitFor(() =>
      expect(nextSteps()).toEqual(["En consulta", "Completada"]),
    );
    // La etiqueta de estado de la fila ya dice «Ha llegado».
    expect(
      screen.getAllByText("Ha llegado").some((el) => el.tagName === "SPAN"),
    ).toBe(true);
  });

  it("usa la misma leyenda que la Agenda", () => {
    renderInicio([]);
    expect(screen.getByText("Días con citas:")).toBeInTheDocument();
    expect(screen.getByText("Bastante hueco")).toBeInTheDocument();
    expect(screen.getByText("Poco hueco")).toBeInTheDocument();
    expect(screen.getByText("Completo")).toBeInTheDocument();
    expect(screen.queryByText("Disponible")).not.toBeInTheDocument();
  });

  it("el punto del día sale de los huecos que quedan", () => {
    renderInicio([cita("1", "16", { durationMinutes: 150 }), cita("2", "17")]);
    const dot = (day: number) =>
      dayButton(day).querySelector("[data-dot]")?.getAttribute("data-dot");
    expect(dot(16)).toBe("partial");
    expect(dot(17)).toBe("free");
    expect(dot(18)).toBeUndefined();
    expect(dayButton(18)).toHaveAccessibleName(/Sin citas/);
  });

  it("hoy, pasado el cierre, no ofrece hueco", () => {
    at("14:00");
    renderInicio([]);
    expect(dayButton(15)).toHaveAccessibleName(
      /No quedan huecos libres este día/,
    );
    expect(dayButton(16)).not.toHaveAccessibleName(/No quedan huecos/);
  });

  it("los días pasados no se pueden elegir", () => {
    renderInicio([cita("1", "14")]);
    expect(dayButton(14)).toBeDisabled();
    expect(dayButton(15)).toBeEnabled();
  });
});
