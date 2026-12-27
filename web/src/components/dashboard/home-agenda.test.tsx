import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeAgenda } from "./home-agenda";
import { getMonthAppointmentsAction } from "@/lib/actions/appointments";
import { agendaViewer } from "@/lib/appointment-next-step";
import type { Booking } from "@/lib/booking";
import type { AgendaAppointment, DaySchedule, Schedule } from "@/lib/types";

vi.mock("@/lib/actions/appointments", () => ({
  updateAppointmentAction: vi.fn(),
  cancelAppointmentInPlaceAction: vi.fn(),
  deleteAppointmentInPlaceAction: vi.fn(),
  getMonthAppointmentsAction: vi.fn(() => Promise.resolve([])),
  setAppointmentStatusAction: vi.fn(() => Promise.resolve({ success: true })),
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: () => null,
}));
vi.mock("@/lib/actions/clinical-entries", () => ({}));
vi.mock("@/components/appointments/appointment-form", () => ({
  AppointmentForm: () => null,
}));
vi.mock("@/components/appointments/booking-form", () => ({
  BookingForm: ({ booking }: { booking: Booking }) => (
    <output data-testid="cita">
      {[
        booking.dateKey,
        booking.time,
        booking.practitioners?.map((p) => p.id).join(",") ?? "propia",
      ].join(" ")}
    </output>
  ),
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
  extra: Partial<AgendaAppointment> = {},
): AgendaAppointment => ({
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
  outOfHoursUrgent: false,
  appointmentTypeId: null,
  ...extra,
});

const ana = { id: "ana", label: "Dra. Ana Pérez", firstName: "", lastName: "" };
const luis = { id: "luis", label: "Dr. Luis Gil", firstName: "", lastName: "" };

function renderInicio(
  appointments: AgendaAppointment[],
  extra: Partial<React.ComponentProps<typeof HomeAgenda>> = {},
) {
  const props = {
    initialYear: 2030,
    initialMonth: 0,
    initialAppointments: appointments,
    practitioners: [ana, luis],
    schedule,
    viewer: agendaViewer("recepcion", "nuria"),
    defaultDurationMinutes: 30,
    durationOptions: [15, 30],
    appointmentTypes: [],
    ...extra,
  };
  return render(<HomeAgenda {...props} />);
}
const rows = () =>
  within(screen.getByRole("list", { name: /^Citas del/ })).getAllByRole(
    "listitem",
  );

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

  it("un clic en «Ha llegado» guarda el estado y vuelve a pedir las citas", async () => {
    vi.mocked(getMonthAppointmentsAction).mockResolvedValueOnce([
      cita("1", "15", { status: "arrived" }),
    ]);
    renderInicio([cita("1", "15")]);
    fireEvent.click(
      screen.getByRole("button", { name: "Ha llegado: Paciente 1" }),
    );
    expect(
      await screen.findByRole("button", {
        name: "Pasar a consulta: Paciente 1",
      }),
    ).toBeInTheDocument();
    expect(within(rows()[0]).getByText("Ha llegado")).toBeInTheDocument();
  });

  it("dice cuántos se han atendido, sin contar las canceladas", () => {
    renderInicio([
      cita("1", "15", { status: "completed" }),
      cita("2", "15"),
      cita("3", "15", { status: "cancelled" }),
    ]);
    expect(
      screen.getByRole("heading", { name: "Pacientes de hoy" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 de 2 atendidos")).toBeInTheDocument();
  });

  // Al pasar de mes, la lista decía que hoy no había citas.
  it("mirar otro mes en el calendario no vacía la lista de hoy", async () => {
    vi.mocked(getMonthAppointmentsAction).mockResolvedValueOnce([
      cita("9", "15", { scheduledAt: "2030-02-05T09:00:00+01:00" }),
    ]);
    renderInicio([cita("1", "15")]);
    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(
      await screen.findByRole("button", { name: /\b5 de febrero de 2030/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("Paciente 1")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("viernes, 1 de febrero")).toBeInTheDocument(),
    );
  });

  it("al marcar otro día enseña sus citas, y se puede volver a hoy", () => {
    renderInicio([cita("1", "15"), cita("2", "17")]);
    fireEvent.click(dayButton(17));
    expect(
      screen.getByRole("heading", {
        name: "Pacientes del jueves, 17 de enero",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Paciente 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a hoy" }));
    expect(screen.getByText("Paciente 1")).toBeInTheDocument();
  });

  it("los próximos huecos abren la cita con quien está libre", () => {
    renderInicio([
      cita("1", "15", { scheduledAt: "2030-01-15T10:00:00+01:00" }),
    ]);
    // A las 10:00 Ana ya tiene cita; queda Luis.
    fireEvent.click(
      screen.getByRole("button", { name: "Dar cita a las 10:00" }),
    );
    expect(screen.getByTestId("cita")).toHaveTextContent(
      "2030-01-15 10:00 luis",
    );
  });

  it("sin huecos hoy, ofrece los del siguiente día que tenga", () => {
    at("13:30");
    renderInicio([]);
    expect(screen.getByText("miércoles, 16 de enero")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /^Dar cita a las/ }),
    ).toHaveLength(6);
  });

  it("si las citas cambian en el servidor, la lista también", () => {
    const { rerender } = renderInicio([cita("1", "15")]);
    rerender(
      <HomeAgenda
        initialYear={2030}
        initialMonth={0}
        initialAppointments={[cita("1", "15", { status: "completed" })]}
        practitioners={[ana, luis]}
        schedule={schedule}
        viewer={agendaViewer("recepcion")}
        defaultDurationMinutes={30}
        durationOptions={[30]}
        appointmentTypes={[]}
      />,
    );
    expect(screen.getByText("1 de 1 atendidos")).toBeInTheDocument();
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
    renderInicio([cita("1", "16", { durationMinutes: 150 }), cita("2", "17")], {
      practitioners: null,
    });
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
