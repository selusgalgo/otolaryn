import {
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AppointmentPeriodView,
  type PeriodAppointment,
} from "./appointment-period-view";
import type { Schedule } from "@/lib/types";

const reschedule = vi.fn().mockResolvedValue({});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/appointments", () => ({
  rescheduleAppointmentAction: (...args: unknown[]) => reschedule(...args),
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: (props: {
    open?: boolean;
    defaultDate?: string;
    defaultTime?: string;
    defaultPractitionerId?: string;
  }) =>
    props.open ? (
      <div
        role="dialog"
        data-date={props.defaultDate}
        data-time={props.defaultTime}
        data-practitioner={props.defaultPractitionerId}
      />
    ) : null,
}));

const schedule = {
  days: [{ weekday: 2, slots: [{ startTime: "09:00", endTime: "18:00" }] }],
} as Schedule;
const appointment = (
  id: string,
  time: string,
  doctor: string,
  duration = 10,
): PeriodAppointment => ({
  id,
  patientName: `Paciente ${id}`,
  scheduledAt: `2026-11-18T${time}:00+01:00`,
  durationMinutes: duration,
  status: "scheduled",
  practitionerId: doctor,
  practitionerName: doctor,
  practitionerHonorific: null,
});
const props = {
  dateKey: "2026-11-18",
  todayKey: "2026-11-18",
  periodLabel: "18 de noviembre",
  weekDateKeys: [
    "2026-11-16",
    "2026-11-17",
    "2026-11-18",
    "2026-11-19",
    "2026-11-20",
    "2026-11-21",
    "2026-11-22",
  ],
  schedule,
  practitioners: null,
  appointments: [
    appointment("1", "09:00", "Médico A"),
    appointment("2", "09:20", "Médico A"),
    appointment("3", "09:00", "Médico B"),
    appointment("4", "09:00", "Médico C"),
    appointment("5", "09:00", "Médico D", 30),
  ],
};

describe("Agenda con citas cortas", () => {
  it("mantiene las citas de diez minutos legibles y alineadas entre profesionales", () => {
    render(<AppointmentPeriodView {...props} view="day" />);
    const first = screen.getByRole("link", { name: /Ver cita de Paciente 1/ });
    const second = screen.getByRole("link", { name: /Ver cita de Paciente 2/ });
    const otherDoctor = screen.getByRole("link", {
      name: /Ver cita de Paciente 3/,
    });
    expect(first.parentElement).toHaveStyle({ top: "0px", height: "32px" });
    expect(second.parentElement).toHaveStyle({ top: "64px", height: "32px" });
    expect(otherDoctor.parentElement).toHaveStyle({
      top: "0px",
      height: "32px",
    });
    expect(within(first).getByText("Paciente 1")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Editar hora de Paciente 1" }),
    ).toBeInTheDocument();
  });

  it("permite arrastrar una cita de diez minutos a las 09:10", async () => {
    reschedule.mockClear();
    render(<AppointmentPeriodView {...props} view="day" />);
    const card = screen.getByRole("link", {
      name: /Ver cita de Paciente 1/,
    }).parentElement!;
    const column = screen.getByRole("region", { name: "Médico A" });
    const handle = within(card).getByTitle("Arrastrar para cambiar la hora");
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn(),
    };
    const drag = (
      element: HTMLElement,
      type: "dragStart" | "dragOver" | "drop",
      clientY: number,
    ) => {
      const event = createEvent[type](element, { dataTransfer });
      Object.defineProperty(event, "clientY", { value: clientY });
      fireEvent(element, event);
    };
    drag(handle, "dragStart", 2);
    drag(column, "dragOver", 34);
    expect(screen.getByText("09:10 · Soltar aquí")).toBeInTheDocument();
    drag(column, "drop", 34);
    await waitFor(() =>
      expect(reschedule).toHaveBeenCalledWith("1", "2026-11-18", "09:10", 10),
    );
    expect(
      await screen.findByText("Cita movida de 09:00 a 09:10."),
    ).toBeInTheDocument();
  });

  it("una cita confirmada se puede arrastrar, se distingue y deshacer devuelve su estado", async () => {
    reschedule.mockClear();
    render(
      <AppointmentPeriodView
        {...props}
        view="day"
        appointments={[
          { ...appointment("1", "09:00", "Médico A"), status: "confirmed" },
        ]}
      />,
    );
    const link = screen.getByRole("link", { name: /Ver cita de Paciente 1/ });
    expect(link.getAttribute("aria-label")).toContain("Confirmada");
    expect(link.className).toContain("violet");
    expect(link.className).not.toContain("blue");
    const legend = screen.getByLabelText("Estados de las citas");
    expect(within(legend).getByText("Confirmada")).toBeInTheDocument();
    const card = link.parentElement!;
    const column = screen.getByRole("region", { name: "Médico A" });
    const handle = within(card).getByTitle("Arrastrar para cambiar la hora");
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn(),
    };
    const drag = (
      element: HTMLElement,
      type: "dragStart" | "dragOver" | "drop",
      clientY: number,
    ) => {
      const event = createEvent[type](element, { dataTransfer });
      Object.defineProperty(event, "clientY", { value: clientY });
      fireEvent(element, event);
    };
    drag(handle, "dragStart", 2);
    drag(column, "dragOver", 34);
    drag(column, "drop", 34);
    await waitFor(() =>
      expect(reschedule).toHaveBeenCalledWith("1", "2026-11-18", "09:10", 10),
    );
    expect(
      await screen.findByText(
        "Cita movida de 09:00 a 09:10. Vuelve a estar Programada.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() =>
      expect(reschedule).toHaveBeenLastCalledWith(
        "1",
        "2026-11-18",
        "09:00",
        10,
        "confirmed",
      ),
    );
  });

  it("ofrece espacio para leer citas cortas también en la vista semanal", () => {
    render(
      <AppointmentPeriodView
        {...props}
        appointments={[
          appointment("1", "09:00", "Médico A"),
          appointment("2", "09:10", "Médico A"),
        ]}
        view="week"
      />,
    );
    const first = screen.getByRole("link", { name: /Ver cita de Paciente 1/ });
    const second = screen.getByRole("link", { name: /Ver cita de Paciente 2/ });
    expect(first.parentElement).toHaveStyle({ top: "0px", height: "32px" });
    expect(second.parentElement).toHaveStyle({ top: "32px", height: "32px" });
    expect(within(first).getByText("Paciente 1")).toBeVisible();
  });
});

const doctors = [
  { id: "Médico A", label: "Dr. A", firstName: "A", lastName: "A" },
  { id: "Médico B", label: "Dr. B", firstName: "B", lastName: "B" },
];
const slotName = (time: string) =>
  new RegExp(`^Nueva cita el .*18 de noviembre de 2026 a las ${time}$`);

describe("Agenda diaria: huecos pulsables", () => {
  it("permite reservar el tramo libre que queda tras una cita corta", () => {
    render(
      <AppointmentPeriodView
        {...props}
        appointments={[appointment("1", "10:00", "Médico A", 15)]}
        view="day"
      />,
    );
    expect(
      screen.queryByRole("button", {
        name: "Nueva cita con Médico A a las 10:00",
      }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Nueva cita con Médico A a las 10:15",
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-date", "2026-11-18");
    expect(dialog).toHaveAttribute("data-time", "10:15");
    expect(dialog).toHaveAttribute("data-practitioner", "Médico A");
  });
});

describe("Agenda semanal: huecos pulsables", () => {
  it("abre la nueva cita con el día y la hora del hueco", () => {
    render(<AppointmentPeriodView {...props} appointments={[]} view="week" />);
    fireEvent.click(screen.getByRole("button", { name: slotName("10:30") }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-date", "2026-11-18");
    expect(dialog).toHaveAttribute("data-time", "10:30");
    expect(dialog).not.toHaveAttribute("data-practitioner");
  });

  it("no mete los huecos en el orden de tabulación", () => {
    render(<AppointmentPeriodView {...props} appointments={[]} view="week" />);
    expect(
      screen.getByRole("button", { name: slotName("10:30") }),
    ).toHaveAttribute("tabindex", "-1");
  });

  it("con varios profesionales, una hora con cita sigue siendo reservable", () => {
    render(
      <AppointmentPeriodView
        {...props}
        practitioners={doctors}
        appointments={[appointment("1", "10:00", "Médico A", 30)]}
        view="week"
      />,
    );
    expect(
      screen.getByRole("link", { name: /Ver cita de Paciente 1/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: slotName("10:00") }));
    expect(screen.getByRole("dialog")).toHaveAttribute("data-time", "10:00");
    expect(screen.getByRole("dialog")).not.toHaveAttribute("data-practitioner");
  });

  it("con varios profesionales deja una franja libre a la derecha de las tarjetas", () => {
    render(
      <AppointmentPeriodView
        {...props}
        practitioners={doctors}
        appointments={[appointment("1", "10:00", "Médico A", 30)]}
        view="week"
      />,
    );
    const card = screen.getByRole("link", {
      name: /Ver cita de Paciente 1/,
    }).parentElement!;
    expect(card).toHaveClass("right-3.5");
  });

  it("con un profesional filtrado, la parte ocupada no es pulsable", () => {
    render(
      <AppointmentPeriodView
        {...props}
        practitioners={doctors}
        practitionerId="Médico A"
        appointments={[appointment("1", "10:00", "Médico A", 30)]}
        view="week"
      />,
    );
    expect(
      screen.queryByRole("button", { name: slotName("10:00") }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: slotName("10:30") }));
    expect(screen.getByRole("dialog")).toHaveAttribute(
      "data-practitioner",
      "Médico A",
    );
    expect(
      screen.getByRole("link", { name: /Ver cita de Paciente 1/ })
        .parentElement,
    ).not.toHaveClass("right-3.5");
  });
});
