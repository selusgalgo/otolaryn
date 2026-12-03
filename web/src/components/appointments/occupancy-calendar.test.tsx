import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OccupancyCalendar } from "./occupancy-calendar";
import type { CalendarAppointment } from "@/lib/actions/appointments";
import type { Schedule } from "@/lib/types";

vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: (props: {
    open?: boolean;
    defaultDate?: string;
    defaultTime?: string;
    defaultPractitionerId?: string;
    listDayFreeSlots?: boolean;
  }) =>
    props.open ? (
      <div
        role="dialog"
        data-date={props.defaultDate}
        data-time={props.defaultTime}
        data-practitioner={props.defaultPractitionerId}
        data-list-day={String(props.listDayFreeSlots)}
      />
    ) : null,
}));

// Enero de 2030: hoy es martes 15; sábados y domingos cerrado.
const schedule = {
  days: [0, 1, 2, 3, 4].map((weekday) => ({
    weekday,
    slots: [{ startTime: "09:00", endTime: "18:00" }],
  })),
} as Schedule;

function cita(
  id: string,
  day: string,
  overrides: Partial<CalendarAppointment> = {},
): CalendarAppointment {
  return {
    id,
    scheduledAt: `2030-01-${day}T10:00:00+01:00`,
    durationMinutes: 30,
    status: "scheduled",
    patientId: `p${id}`,
    patientName: `Paciente ${id}`,
    practitionerId: "doc",
    ...overrides,
  };
}

function renderCalendar(
  appointments: CalendarAppointment[] = [],
  extra: Partial<React.ComponentProps<typeof OccupancyCalendar>> = {},
) {
  return render(
    <OccupancyCalendar
      year={2030}
      month={0}
      appointments={appointments}
      allAppointments={appointments}
      schedule={schedule}
      from="2030-01-01"
      to="2030-01-31"
      {...extra}
    />,
  );
}

// jsdom no implementa la navegación: se cancela la nativa para que no ensucie
// la salida; el onClick de React sigue viendo el clic.
function clickWithoutNavigating(element: HTMLElement) {
  element.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(element);
}

const dayButton = (day: number) =>
  screen.getByRole("button", { name: new RegExp(`${day} de enero de 2030`) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-01-15T10:00:00+01:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Agenda en vista mes: crear una cita desde un día", () => {
  it("abre la nueva cita con ese día, sin hora, al pulsar un día abierto", () => {
    renderCalendar();
    fireEvent.click(dayButton(17));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-date", "2030-01-17");
    expect(dialog).not.toHaveAttribute("data-time");
    expect(dialog).toHaveAttribute("data-list-day", "true");
  });

  it("pasa el profesional filtrado al formulario", () => {
    renderCalendar([], { practitionerId: "doc" });
    fireEvent.click(dayButton(17));
    expect(screen.getByRole("dialog")).toHaveAttribute(
      "data-practitioner",
      "doc",
    );
  });

  it("también abre el formulario en hoy y en un día completo", () => {
    const lleno = cita("1", "17", {
      durationMinutes: 540,
      scheduledAt: "2030-01-17T09:00:00+01:00",
    });
    renderCalendar([lleno]);
    expect(dayButton(17).getAttribute("aria-label")).toMatch(/Completo/);
    fireEvent.click(dayButton(17));
    expect(screen.getByRole("dialog")).toHaveAttribute(
      "data-date",
      "2030-01-17",
    );
  });

  it("indica la fecha completa y la ocupación en el aria-label", () => {
    renderCalendar();
    expect(dayButton(17).getAttribute("aria-label")).toMatch(
      /^Nueva cita el jueves,? 17 de enero de 2030\. Disponible\.$/,
    );
  });

  it("enlaza '3 citas' a las citas del día sin abrir el formulario", () => {
    renderCalendar([cita("1", "17"), cita("2", "17"), cita("3", "17")]);
    const link = screen.getByRole("link", { name: "3 citas" });
    expect(link.getAttribute("href")).toContain("from=2030-01-17");
    expect(link.getAttribute("href")).toContain("to=2030-01-17");
    expect(link.closest("button")).toBeNull();
    clickWithoutNavigating(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("escribe '1 cita' en singular y no cuenta las canceladas", () => {
    renderCalendar([
      cita("1", "17"),
      cita("2", "17", { status: "cancelled" }),
      cita("3", "18", { status: "cancelled" }),
    ]);
    expect(screen.getByRole("link", { name: "1 cita" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /citas/ }),
    ).not.toBeInTheDocument();
  });

  it("no abre nada en un día cerrado y lo dice de forma accesible", () => {
    renderCalendar();
    const sabado = dayButton(19);
    expect(sabado).toHaveAttribute("aria-disabled", "true");
    expect(sabado.getAttribute("aria-label")).toMatch(
      /La clínica no atiende este día/,
    );
    fireEvent.click(sabado);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("conserva el enlace a las citas de un día cerrado", () => {
    renderCalendar([cita("1", "19")]);
    expect(screen.getByRole("link", { name: "1 cita" })).toBeInTheDocument();
  });

  it("lleva a sus citas desde un día pasado, sin abrir el formulario", () => {
    renderCalendar();
    const link = screen.getByRole("link", { name: "10" });
    expect(link.getAttribute("href")).toContain("from=2030-01-10");
    clickWithoutNavigating(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lleva a sus citas desde un día de otro mes", () => {
    renderCalendar();
    const grid = screen.getByText("lun").parentElement!.parentElement!;
    const links = within(grid).getAllByRole("link", { name: "1" });
    expect(
      links.some((l) => l.getAttribute("href")?.includes("from=2030-02-01")),
    ).toBe(true);
  });
});
