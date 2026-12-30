import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WaitingRoom } from "./waiting-room";
import { agendaViewer } from "@/lib/appointment-next-step";
import type { AgendaAppointment, AppointmentStatus } from "@/lib/types";

const { setStatus } = vi.hoisted(() => ({
  setStatus: vi.fn(() => Promise.resolve({ success: true })),
}));
vi.mock("@/lib/actions/appointments", () => ({
  updateAppointmentAction: vi.fn(),
  cancelAppointmentInPlaceAction: vi.fn(),
  deleteAppointmentInPlaceAction: vi.fn(),
  setAppointmentStatusAction: setStatus,
}));
vi.mock("@/lib/actions/clinical-entries", () => ({}));
vi.mock("@/components/appointments/appointment-form", () => ({
  AppointmentForm: () => null,
}));

const cita = (
  id: string,
  status: AppointmentStatus,
  extra: Partial<AgendaAppointment> = {},
): AgendaAppointment => ({
  id,
  scheduledAt: `2030-01-15T0${id}:00:00+01:00`,
  durationMinutes: 30,
  status,
  patientId: `p${id}`,
  patientName: `Paciente ${id}`,
  practitionerId: "ana",
  practitionerName: "Ana Pérez",
  practitionerHonorific: "Dra.",
  notes: null,
  outOfHoursUrgent: false,
  appointmentTypeId: null,
  ...extra,
});

const renderRoom = (appointments: AgendaAppointment[]) =>
  render(
    <WaitingRoom
      appointments={appointments}
      tools={{
        viewer: agendaViewer("recepcion", "nuria"),
        todayKey: "2030-01-15",
        practitioners: [],
        durationOptions: [30],
      }}
    />,
  );
const patients = () =>
  within(screen.getByRole("list", { name: "Citas de hoy" }))
    .getAllByRole("listitem")
    .map(
      (li) => within(li).getByRole("link", { name: /^Paciente/ }).textContent,
    );
const counter = (name: string) => screen.getByRole("button", { name });

describe("Pacientes de hoy", () => {
  it("cada número enseña solo a los suyos y se quita igual", () => {
    renderRoom([
      cita("1", "completed"),
      cita("2", "in_consultation"),
      cita("3", "arrived"),
      cita("4", "confirmed"),
      cita("5", "scheduled"),
      cita("6", "cancelled"),
      cita("7", "no_show"),
    ]);
    expect(patients()).toHaveLength(7);
    fireEvent.click(counter("2 Por llegar"));
    expect(counter("2 Por llegar")).toHaveAttribute("aria-pressed", "true");
    expect(patients()).toEqual(["Paciente 4", "Paciente 5"]);
    fireEvent.click(counter("1 Esperando"));
    expect(patients()).toEqual(["Paciente 3"]);
    fireEvent.click(counter("1 Esperando"));
    expect(patients()).toHaveLength(7);
    fireEvent.click(counter("1 Atendidos"));
    fireEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(patients()).toHaveLength(7);
  });

  it("un número a cero dice que no hay nadie", () => {
    renderRoom([cita("5", "scheduled")]);
    fireEvent.click(counter("0 Esperando"));
    expect(screen.getByText("Nadie ahora mismo.")).toBeInTheDocument();
  });

  it("cada cita dice quién atiende y el motivo", () => {
    renderRoom([
      cita("1", "scheduled", { notes: "  Revisión de oído  " }),
      cita("2", "scheduled", {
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
    renderRoom([cita("1", "scheduled")]);
    const nameColumn = screen.getByRole("link", {
      name: "Paciente 1",
    }).parentElement;
    expect(nameColumn).toHaveClass("min-w-40", "flex-1");
    expect(nameColumn).not.toHaveClass("min-w-0");
  });

  it("un clic en «Marcar llegada» guarda el estado", () => {
    renderRoom([cita("1", "scheduled")]);
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar llegada: Paciente 1" }),
    );
    expect(setStatus).toHaveBeenCalledWith("1", "arrived");
  });

  it("sin citas no hay contadores", () => {
    renderRoom([]);
    expect(screen.getByText("Hoy no hay citas.")).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });
});
