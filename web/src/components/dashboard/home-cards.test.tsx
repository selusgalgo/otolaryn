import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { FirstStepsCard } from "./first-steps-card";
import { FreeSlotsCard } from "./free-slots-card";
import { HomeViewSwitch } from "./home-view-switch";
import { PractitionersTodayCard } from "./practitioners-today-card";
import { WeekAhead } from "./week-ahead";
import type { Booking } from "@/lib/booking";
import type { PractitionerDay } from "@/lib/home-day";
import type { DaySchedule } from "@/lib/types";

vi.mock("@/lib/actions/appointments", () => ({}));
vi.mock("@/components/appointments/booking-form", () => ({
  BookingForm: ({ booking }: { booking: Booking }) => (
    <output data-testid="cita">
      {[booking.dateKey, booking.time, booking.practitionerId].join(" ")}
    </output>
  ),
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: () => <button type="button">Nueva cita</button>,
}));
vi.mock("@/components/patients/create-patient-dialog", () => ({
  CreatePatientDialog: () => <button type="button">Nuevo paciente</button>,
}));
vi.mock("@/components/patients/import-patients-dialog", () => ({
  ImportPatientsDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">Resultado de importar</div> : null,
}));

const person = (id: string, label: string) => ({
  id,
  label,
  firstName: "",
  lastName: "",
});
const ana = person("ana", "Dra. Ana Pérez");
const luis = person("luis", "Dr. Luis Gil");

describe("Próximos huecos", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-15T09:00:00+01:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const schedule = {
    days: Array.from({ length: 7 }, (_, weekday): DaySchedule => ({
      weekday,
      slots: [{ startTime: "09:00", endTime: "13:00" }],
    })),
  };
  const props = {
    todayKey: "2030-01-15",
    appointments: [],
    schedule,
    defaultDurationMinutes: 30,
    durationOptions: [30],
    appointmentTypes: [],
  };

  it("cada hora dice con quién es, y la cita se abre con esa persona", () => {
    render(
      <FreeSlotsCard
        {...props}
        next={{
          dateKey: "2030-01-15",
          slots: [
            { time: "10:00", practitioner: ana },
            { time: "10:00", practitioner: luis },
          ],
        }}
      />,
    );
    expect(screen.getByText("Hoy")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Dar cita a las 10:00 con Dr. Luis Gil",
      }),
    );
    expect(screen.getByTestId("cita")).toHaveTextContent(
      "2030-01-15 10:00 luis",
    );
  });

  it("sin ninguno en los próximos días, lleva a la Agenda", () => {
    render(<FreeSlotsCard {...props} next={null} />);
    expect(
      screen.getByText("No quedan huecos en los próximos 7 días."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Buscar en la Agenda" }),
    ).toBeInTheDocument();
  });
});

describe("Próximos 7 días", () => {
  it("cada día abre el suyo en la Agenda, con sus citas o por qué no hay", () => {
    render(
      <WeekAhead
        practitionerId="ana"
        days={[
          { dateKey: "2030-01-15", count: 4, closed: null },
          { dateKey: "2030-01-16", count: 1, closed: null },
          { dateKey: "2030-01-17", count: 0, closed: "Festivo: San Antón" },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: "Hoy 4 citas" })).toHaveAttribute(
      "href",
      "/appointments?date=2030-01-15&view=day&practitionerId=ana",
    );
    expect(
      screen.getByRole("link", { name: "Mié 16 1 cita" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Jue 17 Festivo: San Antón" }),
    ).toBeInTheDocument();
  });
});

describe("Profesionales hoy", () => {
  const day = (extra: Partial<PractitionerDay>): PractitionerDay => ({
    practitioner: ana,
    hours: "09:00 a 14:00",
    partialAbsence: null,
    absentUntil: null,
    firstSlot: "10:15",
    total: 5,
    done: 1,
    ...extra,
  });

  it("quién trabaja, cómo va y quién falta", () => {
    render(
      <PractitionersTodayCard
        todayKey="2030-01-15"
        days={[
          day({}),
          day({
            practitioner: luis,
            hours: null,
            absentUntil: "2030-01-20",
            firstSlot: null,
            total: 0,
            done: 0,
          }),
        ]}
      />,
    );
    const [first, second] = within(
      screen.getByRole("list", { name: "Profesionales hoy" }),
    ).getAllByRole("listitem");
    expect(first).toHaveTextContent("09:00 a 14:00 · primer hueco a las 10:15");
    expect(first).toHaveTextContent("1 de 5 atendidos");
    expect(
      screen.getByRole("link", { name: "Ver la agenda de Dra. Ana Pérez" }),
    ).toHaveAttribute(
      "href",
      "/appointments?date=2030-01-15&view=day&practitionerId=ana",
    );
    expect(second).toHaveTextContent("Ausente hasta el 20 de enero");
    expect(second).not.toHaveTextContent("atendidos");
    // El enlace cubre la fila entera, pero las horas quedan fuera de él: se
    // leen como texto.
    const link = within(first).getByRole("link");
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    expect(link).toHaveTextContent(/^Dra\. Ana Pérez$/);
    expect(first.querySelector("[data-slot=tint-icon]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

describe("Mis pacientes o Toda la clínica", () => {
  it("solo sale para quien tiene las dos", () => {
    const { container, rerender } = render(
      <HomeViewSwitch views={["desk"]} current="desk" />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<HomeViewSwitch views={["doctor", "clinic"]} current="clinic" />);
    expect(screen.getByRole("link", { name: "Mis pacientes" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    const current = screen.getByRole("link", { name: "Toda la clínica" });
    expect(current).toHaveAttribute("href", "/dashboard?view=clinic");
    expect(current).toHaveAttribute("aria-current", "page");
  });
});

describe("Tus primeros pasos", () => {
  it("sin la agenda lista, la cita todavía no se ofrece", () => {
    const { rerender } = render(
      <FirstStepsCard show agendaReady={false} practitioners={[]} />,
    );
    expect(
      screen.queryByRole("button", { name: "Nueva cita" }),
    ).not.toBeInTheDocument();
    rerender(<FirstStepsCard show agendaReady practitioners={[ana]} />);
    expect(
      screen.getByRole("button", { name: "Nueva cita" }),
    ).toBeInTheDocument();
  });

  it("al importar, la tarjeta se va pero el resultado se queda", () => {
    const { rerender } = render(
      <FirstStepsCard show agendaReady practitioners={[ana]} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Importar pacientes" }));
    rerender(<FirstStepsCard show={false} agendaReady practitioners={[ana]} />);
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Resultado de importar",
    );
    expect(screen.queryByText("Tus primeros pasos")).not.toBeInTheDocument();
  });
});
