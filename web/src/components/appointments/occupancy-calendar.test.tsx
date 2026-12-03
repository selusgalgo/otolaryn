import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OccupancyCalendar } from "./occupancy-calendar";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, Schedule } from "@/lib/types";

// Next sincroniza history.replaceState con useSearchParams; aquí se imita.
const urlListeners = vi.hoisted(() => new Set<() => void>());
vi.mock("next/navigation", () => ({
  useSearchParams: () => {
    useSyncExternalStore(
      (listener) => {
        urlListeners.add(listener);
        return () => urlListeners.delete(listener);
      },
      () => window.location.search,
    );
    return new URLSearchParams(window.location.search);
  },
}));

vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: (props: {
    triggerLabel?: string;
    defaultDate?: string;
    defaultTime?: string;
    defaultPractitionerId?: string;
    listDayFreeSlots?: boolean;
  }) => (
    <>
      <button type="button" data-testid="abrir-nueva-cita">
        {props.triggerLabel ?? "Nueva cita"}
      </button>
      <div
        data-testid="nueva-cita"
        data-date={props.defaultDate}
        data-time={props.defaultTime}
        data-practitioner={props.defaultPractitionerId}
        data-list-day={String(props.listDayFreeSlots)}
      />
    </>
  ),
}));

vi.mock("@/components/appointments/appointment-row-actions", () => ({
  AppointmentRowActions: (props: {
    appointment: Appointment;
    canDelete: boolean;
  }) => (
    <span
      data-testid={`acciones-${props.appointment.id}`}
      data-can-delete={String(props.canDelete)}
    />
  ),
}));

// Enero de 2030: hoy es martes 15; sábados y domingos cerrado.
const schedule = {
  days: [0, 1, 2, 3, 4].map((weekday) => ({
    weekday,
    slots: [{ startTime: "09:00", endTime: "18:00" }],
  })),
} as Schedule;

const practitioners: PractitionerOption[] = [
  { id: "doc", label: "Dra. Ana Pérez", firstName: "Ana", lastName: "Pérez" },
  { id: "otro", label: "Dr. Luis Gil", firstName: "Luis", lastName: "Gil" },
];

function cita(
  id: string,
  day: string,
  overrides: Partial<Appointment> = {},
): Appointment {
  return {
    id,
    tenantId: "t",
    patientId: `p${id}`,
    practitionerId: "doc",
    practitionerName: "Ana Pérez",
    practitionerHonorific: "Dra.",
    patientName: `Paciente ${id}`,
    scheduledAt: `2030-01-${day}T10:00:00+01:00`,
    durationMinutes: 30,
    status: "scheduled",
    notes: null,
    createdAt: "2030-01-01T00:00:00Z",
    ...overrides,
  };
}

function renderCalendar(
  appointments: Appointment[] = [],
  extra: Partial<React.ComponentProps<typeof OccupancyCalendar>> = {},
) {
  return render(
    <OccupancyCalendar
      year={2030}
      month={0}
      appointments={appointments}
      allAppointments={appointments}
      schedule={schedule}
      canDelete
      {...extra}
    />,
  );
}

const dayButton = (day: number) =>
  screen.getByRole("button", { name: new RegExp(`${day} de enero de 2030`) });

const press = (day: number) => fireEvent.click(dayButton(day));

const listTitle = () => screen.getByRole("heading", { level: 2 });

const listCount = () => listTitle().nextElementSibling;

const newAppointmentButton = () => screen.queryByTestId("abrir-nueva-cita");

const urlDate = () => new URLSearchParams(window.location.search).get("date");

const originalReplaceState = window.history.replaceState.bind(window.history);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-01-15T10:00:00+01:00"));
  originalReplaceState(null, "", "/appointments?view=month");
  window.history.replaceState = (data, unused, url) => {
    originalReplaceState(data, unused, url);
    act(() => urlListeners.forEach((listener) => listener()));
  };
});
afterEach(() => {
  window.history.replaceState = originalReplaceState;
  vi.useRealTimers();
});

describe("día activo al entrar", () => {
  it("es hoy si el mes visible es el actual", () => {
    renderCalendar();
    expect(dayButton(15)).toHaveAttribute("aria-pressed", "true");
    expect(listTitle()).toHaveTextContent(/^Martes,? 15 de enero$/);
  });

  it("es el de ?date= si cae dentro del mes", () => {
    originalReplaceState(null, "", "/appointments?view=month&date=2030-01-22");
    renderCalendar();
    expect(dayButton(22)).toHaveAttribute("aria-pressed", "true");
    expect(dayButton(15)).toHaveAttribute("aria-pressed", "false");
    expect(listTitle()).toHaveTextContent(/^Martes,? 22 de enero$/);
  });

  it("es el día 1 en un mes que no es el actual", () => {
    originalReplaceState(null, "", "/appointments?view=month&from=2030-02-01");
    renderCalendar([], { month: 1 });
    expect(
      screen.getByRole("button", { name: /^viernes,? 1 de febrero de 2030/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(listTitle()).toHaveTextContent(/^Viernes,? 1 de febrero$/);
  });

  it("ignora un ?date= que no es una fecha", () => {
    originalReplaceState(null, "", "/appointments?view=month&date=31-02-2030");
    renderCalendar();
    expect(dayButton(15)).toHaveAttribute("aria-pressed", "true");
  });
});

describe("pulsar un día", () => {
  it("lo marca, enseña sus citas al lado y lo guarda en la URL", () => {
    renderCalendar([cita("1", "17"), cita("2", "18")]);
    press(17);
    expect(dayButton(17)).toHaveAttribute("aria-pressed", "true");
    expect(dayButton(15)).toHaveAttribute("aria-pressed", "false");
    expect(urlDate()).toBe("2030-01-17");
    expect(listTitle()).toHaveTextContent(/^Jueves,? 17 de enero$/);
    expect(screen.getByText("Paciente 1")).toBeInTheDocument();
    expect(screen.queryByText("Paciente 2")).not.toBeInTheDocument();
    expect(screen.getByTestId("nueva-cita")).toHaveAttribute(
      "data-date",
      "2030-01-17",
    );
  });

  it("conserva el resto de la URL al cambiar de día", () => {
    originalReplaceState(
      null,
      "",
      "/appointments?view=month&practitionerId=doc",
    );
    renderCalendar();
    press(17);
    const params = new URLSearchParams(window.location.search);
    expect(params.get("view")).toBe("month");
    expect(params.get("practitionerId")).toBe("doc");
  });

  it("funciona en un día pasado y en uno cerrado", () => {
    renderCalendar([cita("1", "10"), cita("2", "19")]);
    press(10);
    expect(screen.getByText("Paciente 1")).toBeInTheDocument();
    press(19);
    expect(dayButton(19)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Paciente 2")).toBeInTheDocument();
  });

  it("los días de meses vecinos llevan a ese mes con ese día activo", () => {
    renderCalendar([], { practitionerId: "doc" });
    const grid = screen.getByText("lun").parentElement!.parentElement!;
    const links = within(grid).getAllByRole("link");
    const febrero = links.find((l) =>
      l.getAttribute("href")?.includes("date=2030-02-01"),
    )!;
    expect(febrero.getAttribute("href")).toContain("view=month");
    expect(febrero.getAttribute("href")).toContain("practitionerId=doc");
    const diciembre = links.find((l) =>
      l.getAttribute("href")?.includes("date=2029-12-31"),
    );
    expect(diciembre).toBeDefined();
  });

  it("las flechas del mes parten del día activo", () => {
    renderCalendar();
    press(17);
    expect(
      screen.getByRole("link", { name: "Mes siguiente" }).getAttribute("href"),
    ).toContain("date=2030-02-17");
    expect(
      screen.getByRole("link", { name: "Mes anterior" }).getAttribute("href"),
    ).toContain("date=2029-12-17");
  });
});

describe("la lista del día", () => {
  it("ordena por hora y no cuenta las canceladas", () => {
    renderCalendar([
      cita("tarde", "15", { scheduledAt: "2030-01-15T16:00:00+01:00" }),
      cita("mañana", "15", { scheduledAt: "2030-01-15T09:30:00+01:00" }),
      cita("baja", "15", {
        status: "cancelled",
        scheduledAt: "2030-01-15T12:00:00+01:00",
      }),
    ]);
    const filas = screen.getAllByRole("listitem");
    expect(filas.map((f) => f.textContent)).toEqual([
      expect.stringContaining("09:30"),
      expect.stringContaining("12:00"),
      expect.stringContaining("16:00"),
    ]);
    expect(listCount()).toHaveTextContent("2 citas");
    expect(filas[1]).toHaveClass("opacity-60");
    expect(filas[0]).not.toHaveClass("opacity-60");
  });

  it("escribe '1 cita' en singular", () => {
    renderCalendar([cita("1", "15")]);
    expect(listCount()).toHaveTextContent("1 cita");
  });

  it("enseña hora, paciente, estado y enlaces a la cita y a la ficha", () => {
    renderCalendar([cita("7", "15")]);
    const fila = screen.getByRole("listitem");
    expect(within(fila).getByRole("link", { name: "10:00" })).toHaveAttribute(
      "href",
      "/appointments/7",
    );
    expect(
      within(fila).getByRole("link", { name: "Paciente 7" }),
    ).toHaveAttribute("href", "/patients/p7");
    expect(within(fila).getByText("Programada")).toBeInTheDocument();
    expect(screen.getByTestId("acciones-7")).toHaveAttribute(
      "data-can-delete",
      "true",
    );
  });

  it("pasa canDelete tal cual a las acciones", () => {
    renderCalendar([cita("7", "15")], { canDelete: false });
    expect(screen.getByTestId("acciones-7")).toHaveAttribute(
      "data-can-delete",
      "false",
    );
  });

  it("enseña el profesional con 'Todos' y lo oculta con un filtro o sin selector", () => {
    const { unmount } = renderCalendar([cita("1", "15")], { practitioners });
    expect(
      within(screen.getByRole("listitem")).getByText("Dra. Ana Pérez"),
    ).toBeInTheDocument();
    unmount();

    const filtrado = renderCalendar([cita("1", "15")], {
      practitioners,
      practitionerId: "doc",
    });
    expect(
      within(screen.getByRole("listitem")).queryByText("Dra. Ana Pérez"),
    ).toBeNull();
    filtrado.unmount();

    renderCalendar([cita("1", "15")], { practitioners: null });
    expect(screen.queryByText("Dra. Ana Pérez")).not.toBeInTheDocument();
  });

  it("dice que no hay citas en un día abierto vacío", () => {
    renderCalendar();
    expect(screen.getByText("No hay citas este día.")).toBeInTheDocument();
  });

  it("dice que la clínica no atiende en un día cerrado, y lista sus citas si las tiene", () => {
    renderCalendar([cita("1", "19")]);
    press(18 + 1);
    expect(screen.queryByText(/La clínica no atiende/)).not.toBeInTheDocument();
    expect(screen.getByText("Paciente 1")).toBeInTheDocument();
    press(20);
    expect(
      screen.getByText("La clínica no atiende este día."),
    ).toBeInTheDocument();
  });
});

describe("Nueva cita desde la lista", () => {
  it("se llama con el día y lo abre con sus horas libres", () => {
    renderCalendar();
    press(17);
    expect(newAppointmentButton()).toHaveTextContent(
      /^Nueva cita el jueves 17$/,
    );
    const dialog = screen.getByTestId("nueva-cita");
    expect(dialog).toHaveAttribute("data-date", "2030-01-17");
    expect(dialog).not.toHaveAttribute("data-time");
    expect(dialog).toHaveAttribute("data-list-day", "true");
  });

  it("pasa el profesional filtrado", () => {
    renderCalendar([], { practitioners, practitionerId: "doc" });
    expect(screen.getByTestId("nueva-cita")).toHaveAttribute(
      "data-practitioner",
      "doc",
    );
  });

  it("no aparece en un día cerrado, pero sí en uno pasado o completo", () => {
    renderCalendar([
      cita("1", "17", {
        durationMinutes: 540,
        scheduledAt: "2030-01-17T09:00:00+01:00",
      }),
    ]);
    press(19);
    expect(newAppointmentButton()).toBeNull();
    press(10);
    expect(newAppointmentButton()).toHaveTextContent(
      /^Nueva cita el jueves 10$/,
    );
    press(17);
    expect(dayButton(17).getAttribute("aria-label")).toMatch(/Completo/);
    expect(newAppointmentButton()).not.toBeNull();
  });
});

describe("cada día es un único botón", () => {
  it("indica fecha, ocupación y número de citas en el aria-label", () => {
    renderCalendar([cita("1", "17"), cita("2", "17")]);
    expect(dayButton(17).getAttribute("aria-label")).toMatch(
      /^jueves,? 17 de enero de 2030\. Disponible\. 2 citas$/,
    );
    expect(dayButton(18).getAttribute("aria-label")).toMatch(
      /^viernes,? 18 de enero de 2030\. Disponible\. Sin citas$/,
    );
    expect(dayButton(19).getAttribute("aria-label")).toMatch(
      /^sábado,? 19 de enero de 2030\. La clínica no atiende este día\. Sin citas$/,
    );
  });

  it("muestra el recuento como texto dentro del botón, sin enlaces", () => {
    renderCalendar([
      cita("1", "17"),
      cita("2", "17"),
      cita("3", "17", { status: "cancelled" }),
      cita("4", "18"),
    ]);
    expect(within(dayButton(17)).getByText("2 citas")).toBeInTheDocument();
    expect(within(dayButton(18)).getByText("1 cita")).toBeInTheDocument();
    expect(within(dayButton(17)).queryByRole("link")).toBeNull();
    expect(
      screen.queryByRole("link", { name: /\d+ citas?/ }),
    ).not.toBeInTheDocument();
  });

  it("distingue hoy del día activo", () => {
    renderCalendar();
    press(17);
    expect(dayButton(15)).toHaveAttribute("aria-current", "date");
    expect(dayButton(15)).toHaveAttribute("aria-pressed", "false");
    expect(dayButton(15).className).toContain("ring-1");
    expect(dayButton(17)).not.toHaveAttribute("aria-current");
    expect(dayButton(17)).toHaveAttribute("aria-pressed", "true");
    expect(dayButton(17).className).toContain("ring-2");
    expect(dayButton(17).className).not.toContain("ring-1");
  });
});

describe("filtro de profesionales", () => {
  const dot = (name: RegExp) =>
    screen
      .getByRole("link", { name })
      .querySelector("span[title]") as HTMLElement;

  it("sus puntos reflejan el día activo", () => {
    renderCalendar(
      [
        cita("1", "17", {
          durationMinutes: 540,
          scheduledAt: "2030-01-17T09:00:00+01:00",
        }),
      ],
      { practitioners },
    );
    expect(dot(/Ana Pérez/)).toHaveAttribute("title", "Disponible");
    press(17);
    expect(dot(/Ana Pérez/)).toHaveAttribute("title", "Completo");
    expect(dot(/Luis Gil/)).toHaveAttribute("title", "Disponible");
    press(18);
    expect(dot(/Ana Pérez/)).toHaveAttribute("title", "Disponible");
    press(19);
    expect(dot(/Ana Pérez/)).toHaveAttribute("title", "Cerrado");
  });

  it("sus enlaces conservan el día activo", () => {
    renderCalendar([], { practitioners });
    press(17);
    const href = screen
      .getByRole("link", { name: /Luis Gil/ })
      .getAttribute("href")!;
    expect(href).toContain("date=2030-01-17");
    expect(href).toContain("practitionerId=otro");
    expect(
      screen
        .getByRole("link", { name: "Todos los profesionales" })
        .getAttribute("href"),
    ).toContain("date=2030-01-17");
  });

  it("no se enseña al usuario profesional", () => {
    renderCalendar([], { practitioners: null });
    expect(
      screen.queryByRole("link", { name: "Todos los profesionales" }),
    ).not.toBeInTheDocument();
  });
});
