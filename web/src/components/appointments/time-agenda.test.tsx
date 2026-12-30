import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgendaTimeGrid } from "./agenda-time-grid";
import { TimeAgenda } from "./time-agenda";
import type { PractitionerOption } from "@/lib/practitioners";
import { agendaViewer } from "@/lib/appointment-next-step";
import type { Booking } from "@/lib/booking";
import type { Appointment, AppointmentType, Schedule } from "@/lib/types";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

vi.mock("@/lib/actions/appointments", () => ({
  getAppointmentPatientAction: vi.fn(async () => ({
    patient: { phone: null, phone2: null, drugAllergies: null },
  })),
  updateAppointmentAction: vi.fn(),
  cancelAppointmentInPlaceAction: vi.fn(),
  deleteAppointmentInPlaceAction: vi.fn(),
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
        booking.durationMinutes,
        booking.practitionerId ?? "propia",
        booking.appointmentTypeId ?? "sin tipo",
      ].join(" ")}
    </output>
  ),
}));

// Martes 15 de enero de 2030. La clínica abre de lunes a viernes de 9 a 14; Ana
// solo los martes de 10 a 12. El miércoles 16 es festivo.
const week = (open: Record<number, [string, string]>) =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: open[weekday]
      ? [{ startTime: open[weekday][0], endTime: open[weekday][1] }]
      : [],
  }));
const morning: [string, string] = ["09:00", "14:00"];
const schedule: Schedule = {
  days: week({ 0: morning, 1: morning, 2: morning, 3: morning, 4: morning }),
  practitioners: [
    { practitionerId: "ana", days: week({ 1: ["10:00", "12:00"] }) },
  ],
  absences: [
    {
      practitionerId: null,
      startsOn: "2030-01-16",
      endsOn: "2030-01-16",
      startTime: null,
      endTime: null,
      holiday: "Fiesta local",
    },
  ],
};
const practitioners: PractitionerOption[] = [
  { id: "ana", label: "Dra. Ana Pérez", firstName: "Ana", lastName: "Pérez" },
  { id: "luis", label: "Dr. Luis Gil", firstName: "Luis", lastName: "Gil" },
];

function cita(
  id: string,
  practitionerId: string | null,
  at: string,
  overrides: Partial<Appointment> = {},
): Appointment {
  return {
    id,
    tenantId: "t",
    patientId: `p${id}`,
    practitionerId,
    practitionerName: null,
    practitionerHonorific: null,
    patientName: `Paciente ${id}`,
    scheduledAt: `${at}:00+01:00`,
    durationMinutes: 30,
    status: "scheduled",
    notes: null,
    outOfHoursUrgent: false,
    appointmentTypeId: null,
    createdAt: "2030-01-01T00:00:00Z",
    ...overrides,
  };
}

const agenda = {
  viewer: agendaViewer("recepcion", "nuria"),
  defaultDurationMinutes: 30,
  durationOptions: [15, 30, 45],
  appointmentTypes: [] as AppointmentType[],
};

const column = (name: RegExp) => screen.getByRole("region", { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-01-15T08:00:00+01:00"));
  push.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("Agenda por horas", () => {
  it("un día: una columna por profesional, con sus citas que llevan al detalle", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-15"]}
        columns={practitioners.map((p) => ({ id: p.id, label: p.label }))}
        appointments={[
          cita("1", "ana", "2030-01-15T10:00", {
            appointmentTypeName: "Revisión",
          }),
          cita("2", "luis", "2030-01-15T09:30", { status: "arrived" }),
          cita("3", "luis", "2030-01-15T11:00", { status: "cancelled" }),
        ]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    const ana = column(/^Dra\. Ana Pérez, martes, 15 de enero/);
    const luis = column(/^Dr\. Luis Gil/);
    expect(
      within(ana).getByRole("link", {
        name: "10:00–10:30, Paciente 1, Programada, Revisión",
      }),
    ).toHaveAttribute("href", "/appointments/1");
    expect(within(luis).getAllByRole("link")).toHaveLength(1);
    expect(
      within(luis).getByRole("link", {
        name: /09:30–10:00, Paciente 2, Ha llegado/,
      }),
    ).toBeInTheDocument();
    // La cancelada no ocupa su hueco.
    expect(screen.queryByText("Paciente 3")).not.toBeInTheDocument();
  });

  it("las citas de quien ya no pasa consulta salen en «Otros»", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-15"]}
        columns={[{ id: "ana", label: "Dra. Ana Pérez" }]}
        appointments={[cita("9", "antiguo", "2030-01-15T12:00")]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    expect(
      within(column(/^Otros/)).getByRole("link", { name: /Paciente 9/ }),
    ).toBeInTheDocument();
  });

  it("un festivo lo dice en la columna", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-16"]}
        columns={[{ id: "luis", label: "Dr. Luis Gil" }]}
        appointments={[]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    expect(column(/^Dr\. Luis Gil/)).toHaveTextContent("Festivo: Fiesta local");
  });

  it("la semana deja fuera los días que nadie atiende y lleva al día al pulsarlo", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="week"
        activeKey="2030-01-15"
        appointments={[cita("1", "luis", "2030-01-17T09:00")]}
        schedule={schedule}
        practitioners={practitioners}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Del 14 al 18 de enero de 2030" }),
    ).toBeInTheDocument();
    const days = screen
      .getAllByRole("link")
      .filter((l) => l.getAttribute("href")?.includes("view=day"))
      .map((l) => l.textContent);
    // De lunes a viernes; el sábado y el domingo no abre nadie. El miércoles
    // es festivo, pero sale: es un día de la semana que se trabaja.
    expect(days).toEqual(["lun 14", "mar 15", "mié 16", "jue 17", "vie 18"]);
    // Dos columnas por día: Ana y Luis.
    expect(
      screen.getAllByRole("region", { name: /^Dra\. Ana Pérez/ }),
    ).toHaveLength(5);
    expect(
      screen.getByRole("link", { name: "Semana siguiente" }),
    ).toHaveAttribute("href", "/appointments?date=2030-01-22&view=week");
  });

  // Revisión de UX (bloque C3): en la semana se leía «10:00 Ca…» y no se
  // sabía de quién era la cita.
  it("en la semana el bloque lleva solo el nombre; la hora sigue en su título", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="week"
        activeKey="2030-01-15"
        appointments={[cita("1", "luis", "2030-01-17T09:00")]}
        schedule={schedule}
        practitioners={practitioners}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    const block = screen.getByRole("link", {
      name: /^09:00–09:30, Paciente 1/,
    });
    expect(block).toHaveTextContent(/^Paciente 1$/);
    expect(block).toHaveAttribute(
      "title",
      "09:00–09:30, Paciente 1, Programada",
    );
  });

  it("en el día el bloque sigue llevando la hora", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="day"
        activeKey="2030-01-15"
        appointments={[cita("1", "luis", "2030-01-15T09:00")]}
        schedule={schedule}
        practitioners={practitioners}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(
      screen.getByRole("link", { name: /^09:00–09:30, Paciente 1/ }),
    ).toHaveTextContent("09:00 Paciente 1");
  });

  // Las barras de color de los bloques no tenían leyenda.
  it("bajo la rejilla, la leyenda de los colores: todos los estados menos «Cancelada»", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="day"
        activeKey="2030-01-15"
        appointments={[]}
        schedule={schedule}
        practitioners={practitioners}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    const legend = screen.getByRole("list", { name: "Colores de las citas" });
    expect(
      within(legend)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Programada",
      "Confirmada",
      "Ha llegado",
      "En consulta",
      "Completada",
      "No presentado",
    ]);
  });

  // «Nueva cita» está ahora en la cabecera de la Agenda, igual en las tres
  // vistas (ver AgendaNewAppointment): aquí ya no se repite.
  it("la barra del día no repite «Nueva cita»", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="day"
        activeKey="2030-01-15"
        appointments={[]}
        schedule={schedule}
        practitioners={practitioners}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Nueva cita" }),
    ).not.toBeInTheDocument();
  });

  // El nombre se partía a media línea en las citas de media hora.
  it("una cita de media hora enseña líneas enteras, sin margen que las corte", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-15"]}
        columns={[{ id: "luis", label: "Dr. Luis Gil" }]}
        appointments={[cita("1", "luis", "2030-01-15T09:00")]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    const link = screen.getByRole("link", { name: /Paciente 1/ });
    expect(link).not.toHaveClass("py-1");
    expect(link.firstElementChild).toHaveClass("line-clamp-2");
    expect(link.firstElementChild).toHaveTextContent("09:00 Paciente 1");
  });

  // Con 7rem por columna, dos profesionales por cinco días no cabían a 1440 px
  // y el viernes salía cortado.
  it("la semana de dos profesionales cabe en un portátil", () => {
    const { container } = render(
      <AgendaTimeGrid
        days={[
          "2030-01-14",
          "2030-01-15",
          "2030-01-16",
          "2030-01-17",
          "2030-01-18",
        ]}
        columns={practitioners.map((p) => ({ id: p.id, label: p.label }))}
        appointments={[]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    const columns = container.querySelector<HTMLElement>(
      "[style*='grid-template-columns']",
    )!.style.gridTemplateColumns;
    const [, hours, count, min] =
      /^([\d.]+)rem repeat\((\d+), minmax\(([\d.]+)rem, 1fr\)\)$/.exec(
        columns,
      )!;
    expect(Number(count)).toBe(10);
    // 1280 px de pantalla menos la barra lateral (240) y los márgenes (32).
    expect((Number(hours) + 10 * Number(min)) * 16).toBeLessThanOrEqual(
      1280 - 240 - 32,
    );
  });

  it("con un profesional filtrado solo sale su columna, y el filtro cambia la URL", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="day"
        activeKey="2030-01-15"
        appointments={[]}
        schedule={schedule}
        practitioners={practitioners}
        practitionerId="ana"
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(column(/^Dra\. Ana Pérez/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Profesional"), {
      target: { value: "" },
    });
    expect(push).toHaveBeenCalledWith("/appointments?date=2030-01-15&view=day");
  });

  it("con un solo profesional no hay filtro", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="day"
        activeKey="2030-01-15"
        appointments={[]}
        schedule={schedule}
        practitioners={[practitioners[0]]}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(screen.queryByLabelText("Profesional")).not.toBeInTheDocument();
  });

  it("un profesional ve solo su propia columna", () => {
    render(
      <TimeAgenda
        {...agenda}
        view="day"
        activeKey="2030-01-15"
        appointments={[cita("1", "ana", "2030-01-15T10:00")]}
        schedule={schedule}
        practitioners={null}
        ownLabel="Dra. Ana Pérez"
        todayKey="2030-01-15"
      />,
    );
    expect(screen.queryByLabelText("Profesional")).not.toBeInTheDocument();
    expect(
      within(column(/^Dra\. Ana Pérez/)).getByRole("link", {
        name: /Paciente 1/,
      }),
    ).toBeInTheDocument();
  });
});

describe("dar cita desde la Agenda por horas", () => {
  const renderDay = (
    appointments: Appointment[] = [],
    extra: Partial<React.ComponentProps<typeof TimeAgenda>> = {},
  ) =>
    render(
      <TimeAgenda
        {...agenda}
        view="day"
        activeKey="2030-01-15"
        appointments={appointments}
        schedule={schedule}
        practitioners={practitioners}
        ownLabel="—"
        todayKey="2030-01-15"
        {...extra}
      />,
    );
  const slots = (name: RegExp) =>
    within(within(column(name)).getByRole("group", { name: /Huecos libres/ }))
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label")!.slice(-5));

  it("ofrece los huecos de cada uno dentro de su horario, sin la hora de cierre", () => {
    renderDay([cita("1", "ana", "2030-01-15T10:30")]);
    expect(slots(/^Dra\. Ana Pérez/)).toEqual(["10:00", "11:00", "11:30"]);
    expect(slots(/^Dr\. Luis Gil/)).toHaveLength(10);
  });

  it("al pulsar uno, la cita ya trae día, hora, duración y profesional", () => {
    renderDay();
    fireEvent.click(
      within(column(/^Dra\. Ana Pérez/)).getByRole("button", {
        name: "Dar cita a las 11:30",
      }),
    );
    expect(screen.getByTestId("cita")).toHaveTextContent(
      "2030-01-15 11:30 30 ana sin tipo",
    );
  });

  it("deja elegir tipo y duración: solo los que atiende y lo que cabe", () => {
    const type = (id: string, minutes: number, ids: string[]) =>
      ({
        id,
        name: id,
        durationMinutes: minutes,
        practitionerIds: ids,
      }) as AppointmentType;
    renderDay([cita("1", "ana", "2030-01-15T10:30")], {
      appointmentTypes: [
        type("corta", 15, []),
        type("larga", 45, ["ana"]),
        type("de-luis", 15, ["luis"]),
      ],
    });
    fireEvent.click(
      within(column(/^Dra\. Ana Pérez/)).getByRole("button", {
        name: "Dar cita a las 10:00",
      }),
    );
    expect(
      screen.getByRole("option", { name: "45 min (no cabe)" }),
    ).toBeDisabled();
    expect(screen.queryByRole("option", { name: /de-luis/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Tipo de cita"), {
      target: { value: "corta" },
    });
    expect(screen.getByTestId("cita")).toHaveTextContent(
      "2030-01-15 10:00 15 ana corta",
    );
    // La duración sale del tipo: no hay otro selector que diga otra cosa.
    expect(screen.queryByLabelText("Duración")).toBeNull();
    expect(screen.getByText("Dura 15 min")).toBeInTheDocument();
    // La suya no cabe: se queda la que había.
    fireEvent.change(screen.getByLabelText("Tipo de cita"), {
      target: { value: "larga" },
    });
    expect(screen.getByTestId("cita")).toHaveTextContent(
      "2030-01-15 10:00 15 ana larga",
    );
    expect(
      screen.getByText("Dura 15 min, en vez de 45: no caben en este hueco"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Cambiar la duración" }),
    );
    expect(screen.getByLabelText("Duración")).toHaveFocus();
    expect(screen.queryByRole("button", { name: /Volver a/ })).toBeNull();
    // Sin tipo, vuelve la duración con la que se abrió.
    fireEvent.change(screen.getByLabelText("Tipo de cita"), {
      target: { value: "" },
    });
    expect(screen.getByTestId("cita")).toHaveTextContent(
      "2030-01-15 10:00 30 ana sin tipo",
    );
  });

  it("con el teclado se entra una vez por columna y se recorre con las flechas", () => {
    renderDay();
    const buttons = within(column(/^Dra\. Ana Pérez/)).getAllByRole("button");
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1, -1, -1]);
    buttons[0].focus();
    fireEvent.keyDown(buttons[0], { key: "ArrowDown" });
    expect(buttons[1]).toHaveFocus();
    fireEvent.keyDown(buttons[1], { key: "ArrowUp" });
    expect(buttons[0]).toHaveFocus();
    fireEvent.keyDown(buttons[0], { key: "ArrowUp" });
    expect(buttons[0]).toHaveFocus();
  });

  it("solo dice que se pulse una hora libre si hay alguna", () => {
    const hint = "Para dar una cita, pulsa una hora libre.";
    const { unmount } = renderDay();
    expect(screen.getByText(hint)).toBeInTheDocument();
    unmount();
    // El 16 es festivo.
    renderDay([], { activeKey: "2030-01-16" });
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });

  it("un día pasado no ofrece huecos, y el profesional da cita en la suya", () => {
    const { unmount } = renderDay([], { activeKey: "2030-01-14" });
    expect(screen.queryByRole("group", { name: /Huecos libres/ })).toBeNull();
    unmount();
    renderDay([], {
      practitioners: null,
      ownLabel: "Dr. Luis Gil",
      viewer: agendaViewer("profesional", "luis"),
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Dar cita a las 09:00" }),
    );
    expect(screen.getByTestId("cita")).toHaveTextContent(
      "2030-01-15 09:00 30 propia",
    );
  });

  it("una cita se abre en su panel, sin salir de la Agenda", async () => {
    renderDay([cita("1", "ana", "2030-01-15T10:30")]);
    fireEvent.click(screen.getByRole("link", { name: /Paciente 1/ }));
    expect(
      await screen.findByRole("dialog", { name: /Paciente 1/ }),
    ).toBeInTheDocument();
  });

  it("dice cuántas citas tiene cada uno y marca la hora actual solo hoy", () => {
    vi.setSystemTime(new Date("2030-01-15T10:15:00+01:00"));
    const { container, unmount } = renderDay([
      cita("1", "ana", "2030-01-15T10:30"),
      cita("2", "ana", "2030-01-15T11:30", { status: "cancelled" }),
    ]);
    expect(screen.getByText("1 cita")).toBeInTheDocument();
    expect(screen.getByText("0 citas")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-now]")).toHaveLength(2);
    unmount();
    const other = renderDay([], { activeKey: "2030-01-17" });
    expect(other.container.querySelector("[data-now]")).toBeNull();
  });

  // Una columna por profesional y día no cabe en la pantalla con más de dos.
  it("la semana de tres profesionales agrupa las citas de todos por día", () => {
    renderDay(
      [
        cita("tarde", "luis", "2030-01-17T11:00"),
        cita("pronto", "eva", "2030-01-17T09:00"),
        cita("no", "eva", "2030-01-17T10:00", { status: "cancelled" }),
      ],
      {
        view: "week",
        practitioners: [
          ...practitioners,
          { id: "eva", label: "Eva Sanz", firstName: "Eva", lastName: "Sanz" },
        ],
      },
    );
    expect(screen.getAllByRole("region", { name: /de enero/ })).toHaveLength(5);
    const thursday = column(/jueves, 17 de enero/);
    expect(
      within(thursday)
        .getAllByRole("listitem")
        .map((li) => li.textContent!.slice(0, 5)),
    ).toEqual(["09:00", "11:00"]);
    expect(thursday).toHaveTextContent("2 citas");
    // Las columnas, desde sm: en el móvil los días van uno debajo de otro.
    expect(thursday.parentElement).toHaveClass(
      "sm:[grid-template-columns:var(--week-columns)]",
    );
    expect(column(/miércoles, 16 de enero/)).toHaveTextContent(
      "Festivo: Fiesta local",
    );
  });
});
