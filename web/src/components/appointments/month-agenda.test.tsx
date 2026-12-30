import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MonthAgenda } from "./month-agenda";
import type { AppointmentTools } from "./appointment-row-actions";
import { agendaViewer } from "@/lib/appointment-next-step";
import type { Booking } from "@/lib/booking";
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

vi.mock("@/components/appointments/book-slot-dialog", () => ({
  BookSlotDialog: ({
    booking,
    onClose,
  }: {
    booking: Booking;
    onClose: () => void;
  }) => (
    <div
      data-testid="nueva-cita"
      data-date={booking.dateKey}
      data-time={booking.time}
      data-duration={booking.durationMinutes}
      data-practitioner={booking.practitionerId}
      data-options={booking.practitioners?.map((p) => p.id).join(",")}
      data-urgent={String(booking.outOfHoursUrgent ?? false)}
      data-type={booking.appointmentTypeId ?? ""}
    >
      <button type="button" onClick={onClose}>
        cerrar
      </button>
    </div>
  ),
}));

vi.mock("@/components/appointments/appointment-row-actions", () => ({
  AppointmentRowActions: (props: {
    appointment: Appointment;
    tools: AppointmentTools;
  }) => (
    <span
      data-testid={`acciones-${props.appointment.id}`}
      data-can-delete={String(props.tools.viewer.canDelete)}
    />
  ),
  useAppointmentActions: () => ({ actions: [], dialogs: null }),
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
    outOfHoursUrgent: false,
    appointmentTypeId: null,
    createdAt: "2030-01-01T00:00:00Z",
    ...overrides,
  };
}

function renderAgenda(
  appointments: Appointment[] = [],
  extra: Partial<React.ComponentProps<typeof MonthAgenda>> = {},
) {
  return render(
    <MonthAgenda
      year={2030}
      month={0}
      appointments={appointments}
      schedule={schedule}
      defaultDurationMinutes={30}
      durationOptions={[15, 30, 45, 60]}
      todayKey="2030-01-15"
      viewer={agendaViewer("recepcion")}
      {...extra}
    />,
  );
}

const dayButton = (day: number) =>
  screen.getByRole("button", { name: new RegExp(`${day} de enero de 2030`) });
const press = (day: number) => fireEvent.click(dayButton(day));
const dot = (day: number) =>
  dayButton(day).querySelector("[data-dot]")?.getAttribute("data-dot");
const slotTimes = () =>
  ["Mañana", "Tarde"].flatMap((name) => {
    const group = screen.queryByRole("group", { name });
    return group
      ? within(group)
          .getAllByRole("button")
          .map((b) => b.textContent!.slice(0, 5))
      : [];
  });
const slot = (time: string) =>
  screen.getByRole("button", { name: new RegExp(`^${time}`) });
const tableTitle = () => screen.getByRole("heading", { name: /^Citas de/ });
const rows = () =>
  screen
    .getAllByRole("list", { name: /^Citas del/ })
    .flatMap((list) => within(list).getAllByRole("listitem"));
const urlDate = () => new URLSearchParams(window.location.search).get("date");

const originalReplaceState = window.history.replaceState.bind(window.history);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-01-15T10:00:00+01:00"));
  originalReplaceState(null, "", "/appointments");
  window.history.replaceState = (data, unused, url) => {
    originalReplaceState(data, unused, url);
    act(() => urlListeners.forEach((listener) => listener()));
  };
});
afterEach(() => {
  window.history.replaceState = originalReplaceState;
  vi.useRealTimers();
});

// Revisión de UX (bloque C2): en el móvil, las citas del día quedaban a
// pantalla y media, tras elegir profesional, tipo, duración y las horas libres.
describe("en el móvil, lo de dar cita va plegado", () => {
  const fold = (name: RegExp) => screen.getByRole("button", { name });
  const content = (button: HTMLElement) =>
    document.getElementById(button.getAttribute("aria-controls") ?? "");

  it("con quién y cuánto dura, en una línea con «Cambiar»", () => {
    renderAgenda([], { practitioners });
    const params = fold(/^Todos los profesionales · 30 min\s*Cambiar$/);
    expect(params).toHaveAttribute("aria-expanded", "false");
    expect(params).toHaveClass("lg:hidden");
    expect(content(params)).toHaveClass("max-lg:hidden");

    fireEvent.click(params);
    expect(params).toHaveAttribute("aria-expanded", "true");
    expect(params).toHaveTextContent("Ocultar");
    expect(content(params)).not.toHaveClass("max-lg:hidden");
  });

  it("las horas libres, en una línea que dice cuántas hay, con «Ver»", () => {
    renderAgenda();
    const hours = fold(/^\d+ horas libres este día\s*Ver$/);
    expect(hours).toHaveAttribute("aria-expanded", "false");
    expect(content(hours)).toHaveClass("max-lg:hidden");
    // Las citas del día no se pliegan.
    expect(
      screen.getByRole("heading", { name: /^Citas del martes, 15 de enero/ }),
    ).toBeInTheDocument();
  });

  it("el resumen sigue al profesional y a la duración elegidos", () => {
    renderAgenda([], { practitioners, practitionerId: practitioners[0].id });
    fireEvent.click(screen.getByRole("button", { name: "45 min" }));
    expect(
      fold(new RegExp(`^${practitioners[0].label} · 45 min\\s*Cambiar$`)),
    ).toBeInTheDocument();
  });
});

describe("día activo", () => {
  it("es hoy al entrar, o el de ?date=", () => {
    const { unmount } = renderAgenda();
    expect(dayButton(15)).toHaveAttribute("aria-pressed", "true");
    expect(dayButton(15)).toHaveAttribute("aria-current", "date");
    unmount();

    originalReplaceState(null, "", "/appointments?date=2030-01-22");
    renderAgenda();
    expect(dayButton(22)).toHaveAttribute("aria-pressed", "true");
    expect(dayButton(15)).toHaveAttribute("aria-pressed", "false");
  });

  it("al pulsar otro cambian las horas, las citas y la URL, que conserva el resto", () => {
    originalReplaceState(null, "", "/appointments?practitionerId=doc");
    renderAgenda([cita("1", "17"), cita("2", "18")]);
    press(17);
    expect(dayButton(17)).toHaveAttribute("aria-pressed", "true");
    expect(urlDate()).toBe("2030-01-17");
    expect(window.location.search).toContain("practitionerId=doc");
    expect(tableTitle()).toHaveTextContent(
      /^Citas del jueves,? 17 de enero \(1\)$/,
    );
    expect(screen.getByText("Paciente 1")).toBeInTheDocument();
    expect(screen.queryByText("Paciente 2")).not.toBeInTheDocument();
    expect(slotTimes()).toContain("09:30");
    expect(slotTimes()).not.toContain("10:00");
  });

  it("los días de meses vecinos y las flechas llevan a otro mes", () => {
    renderAgenda([], { practitioners, practitionerId: "doc" });
    press(17);
    const hrefs = within(screen.getByTestId("dias"))
      .getAllByRole("link")
      .map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/appointments?date=2030-02-01&practitionerId=doc");
    expect(screen.getByRole("link", { name: "Mes siguiente" })).toHaveAttribute(
      "href",
      "/appointments?date=2030-02-17&practitionerId=doc",
    );
    expect(screen.getByRole("link", { name: "Mes anterior" })).toHaveAttribute(
      "href",
      "/appointments?date=2029-12-17&practitionerId=doc",
    );
  });
});

describe("punto de disponibilidad", () => {
  const ocupa = (
    day: string,
    durationMinutes: number,
    practitionerId = "doc",
  ) =>
    cita(`${day}-${practitionerId}`, day, {
      practitionerId,
      durationMinutes,
      scheduledAt: `2030-01-${day}T09:00:00+01:00`,
    });

  it("no sale sin citas y es verde, naranja desde la mitad y rojo al completo", () => {
    // El horario es de 9 horas: la mitad son 270 minutos.
    renderAgenda([ocupa("17", 265), ocupa("18", 270), ocupa("21", 570)]);
    expect(dot(16)).toBeUndefined();
    expect(dot(17)).toBe("free");
    expect(dot(18)).toBe("partial");
    expect(dot(21)).toBe("full");
    expect(dayButton(21).getAttribute("aria-label")).toMatch(
      /\. 1 cita\. Completo$/,
    );
    expect(dayButton(16).getAttribute("aria-label")).toMatch(/\. Sin citas$/);
  });

  it("con todos los profesionales suma el horario de cada uno", () => {
    renderAgenda(
      [
        ocupa("17", 270),
        ocupa("18", 540),
        ocupa("21", 570),
        ocupa("21", 570, "otro"),
        ocupa("22", 570),
        ocupa("22", 540, "otro"),
      ],
      { practitioners },
    );
    expect(dot(17)).toBe("free");
    expect(dot(18)).toBe("partial");
    expect(dot(21)).toBe("full");
    // A "otro" aún se le puede dar la hora de cierre.
    expect(dot(22)).toBe("partial");
  });

  it("sigue en naranja mientras se pueda dar la hora de cierre", () => {
    const cierre = cita("cierre", "18", {
      scheduledAt: "2030-01-18T18:00:00+01:00",
    });
    renderAgenda([ocupa("17", 540), ocupa("18", 540), cierre]);
    press(17);
    expect(slotTimes()).toEqual(["18:00"]);
    expect(dot(17)).toBe("partial");
    press(18);
    expect(slotTimes()).toEqual([]);
    expect(dot(18)).toBe("full");
  });

  it("con mañana y tarde, es rojo cuando se han dado los dos cierres", () => {
    const partido = {
      days: [0, 1, 2, 3, 4].map((weekday) => ({
        weekday,
        slots: [
          { startTime: "09:00", endTime: "13:00" },
          { startTime: "16:00", endTime: "20:00" },
        ],
      })),
    } as Schedule;
    const tarde = (day: string, durationMinutes: number) =>
      cita(`${day}-tarde`, day, {
        durationMinutes,
        scheduledAt: `2030-01-${day}T16:00:00+01:00`,
      });
    renderAgenda(
      [ocupa("17", 240), tarde("17", 270), ocupa("18", 270), tarde("18", 270)],
      { schedule: partido },
    );
    press(17);
    expect(slotTimes()).toEqual(["13:00"]);
    expect(dot(17)).toBe("partial");
    press(18);
    expect(slotTimes()).toEqual([]);
    expect(dot(18)).toBe("full");
  });

  it("no cuenta las canceladas y es neutro en días pasados o cerrados", () => {
    renderAgenda([
      cita("1", "17", { status: "cancelled" }),
      cita("2", "10"),
      cita("3", "19"),
    ]);
    expect(dot(17)).toBeUndefined();
    expect(dot(10)).toBe("none");
    expect(dot(19)).toBe("none");
  });
});

describe("horas libres", () => {
  it("cambian con la duración elegida", () => {
    renderAgenda([cita("1", "17")]);
    press(17);
    expect(slotTimes().slice(0, 3)).toEqual(["09:00", "09:30", "10:30"]);
    fireEvent.click(screen.getByRole("button", { name: "60 min" }));
    expect(slotTimes().slice(0, 3)).toEqual(["09:00", "10:30", "11:30"]);
    const input = screen.getByLabelText("Duración en minutos");
    fireEvent.change(input, { target: { value: "20" } });
    expect(slotTimes().slice(0, 3)).toEqual(["09:00", "09:20", "09:40"]);
  });

  it("una duración no válida mantiene la anterior", () => {
    renderAgenda();
    press(17);
    const input = screen.getByLabelText("Duración en minutos");
    fireEvent.change(input, { target: { value: "2" } });
    expect(slotTimes().slice(0, 2)).toEqual(["09:00", "09:30"]);
    fireEvent.blur(input);
    expect(input).toHaveValue(30);
  });

  it("explica por qué no hay", () => {
    renderAgenda();
    press(19);
    expect(screen.getByText("No hay consulta este día.")).toBeInTheDocument();
    press(10);
    expect(screen.getByText("Este día ya ha pasado.")).toBeInTheDocument();
  });

  it("con todos, dice cuántos hay libres y solo ofrece esos", () => {
    renderAgenda([cita("1", "17")], { practitioners });
    press(17);
    expect(slot("09:00")).toHaveTextContent("2 libres");
    expect(slot("10:00")).toHaveTextContent("1 libre");

    fireEvent.click(slot("09:00"));
    let dialog = screen.getByTestId("nueva-cita");
    expect(dialog).toHaveAttribute("data-options", "doc,otro");
    expect(dialog).not.toHaveAttribute("data-practitioner");
    fireEvent.click(screen.getByText("cerrar"));
    expect(screen.queryByTestId("nueva-cita")).not.toBeInTheDocument();

    fireEvent.click(slot("10:00"));
    dialog = screen.getByTestId("nueva-cita");
    expect(dialog).toHaveAttribute("data-options", "otro");
    expect(dialog).toHaveAttribute("data-practitioner", "otro");
  });

  it("con un solo profesional no se elige ni se cuenta cuántos hay libres", () => {
    renderAgenda([], { practitioners: [practitioners[0]] });
    expect(
      screen.queryByRole("heading", { name: "Profesional" }),
    ).not.toBeInTheDocument();
    expect(slot("16:00")).toHaveTextContent("30 min");
    // La cita sigue siendo suya.
    fireEvent.click(slot("16:00"));
    expect(screen.getByTestId("nueva-cita")).toHaveAttribute(
      "data-practitioner",
      "doc",
    );
  });

  it("las citas de un profesional que ya no atiende no abren huecos", () => {
    const llena = (id: string) =>
      cita(id, "17", {
        practitionerId: id,
        durationMinutes: 600,
        scheduledAt: "2030-01-17T09:00:00+01:00",
      });
    renderAgenda(
      [
        llena("doc"),
        llena("otro"),
        cita("x", "17", { practitionerId: "baja" }),
      ],
      { practitioners },
    );
    press(17);
    expect(slotTimes()).toEqual([]);
    expect(dot(17)).toBe("full");
  });

  it("admite otra hora escrita a mano, con las mismas reglas", () => {
    renderAgenda([cita("1", "17")], { practitioners, practitionerId: "doc" });
    press(17);
    const write = (time: string) => {
      fireEvent.change(screen.getByLabelText("Otra hora"), {
        target: { value: time },
      });
      fireEvent.click(screen.getByRole("button", { name: "Elegir" }));
    };
    fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
    write("08:00");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "La clínica no atiende a esa hora.",
    );
    write("09:40");
    expect(screen.getByRole("alert")).toHaveTextContent("se solapa con otra");
    expect(screen.queryByTestId("nueva-cita")).not.toBeInTheDocument();
    write("10:40");
    expect(screen.getByTestId("nueva-cita")).toHaveAttribute(
      "data-time",
      "10:40",
    );
  });

  // Fase 4 · «Otra hora»: urgencias fuera de horario y horas ya pasadas.
  describe("otra hora: urgencias y horas pasadas", () => {
    const write = (time: string) => {
      fireEvent.change(screen.getByLabelText("Otra hora"), {
        target: { value: time },
      });
      fireEvent.click(screen.getByRole("button", { name: "Elegir" }));
    };

    it("fuera de horario deja darla como urgencia", () => {
      renderAgenda([cita("1", "17")], { practitioners, practitionerId: "doc" });
      press(17);
      fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
      write("08:00");
      expect(screen.getByRole("alert")).toHaveTextContent(
        "La clínica no atiende a esa hora.",
      );
      expect(screen.getByRole("status")).toHaveTextContent(
        "quedará registrada como urgencia",
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Dar como urgencia" }),
      );
      const booking = screen.getByTestId("nueva-cita");
      expect(booking).toHaveAttribute("data-time", "08:00");
      expect(booking).toHaveAttribute("data-urgent", "true");
      expect(booking).toHaveAttribute("data-practitioner", "doc");
    });

    it("una urgencia no salta el solape con otra cita", () => {
      renderAgenda([cita("1", "17", { durationMinutes: 600 })], {
        practitioners,
        practitionerId: "doc",
      });
      press(17);
      fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
      write("18:30");
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Dar como urgencia" }),
      ).not.toBeInTheDocument();
    });

    it("con «Todos», la urgencia es con quien no tiene cita a esa hora", () => {
      renderAgenda(
        [
          cita("1", "17", {
            scheduledAt: "2030-01-17T07:45:00+01:00",
            durationMinutes: 60,
          }),
        ],
        { practitioners },
      );
      press(17);
      fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
      write("08:00");
      fireEvent.click(
        screen.getByRole("button", { name: "Dar como urgencia" }),
      );
      const booking = screen.getByTestId("nueva-cita");
      expect(booking).toHaveAttribute("data-options", "otro");
      expect(booking).toHaveAttribute("data-urgent", "true");
    });

    it("en un día cerrado también se puede dar una urgencia", () => {
      renderAgenda([], { practitioners, practitionerId: "doc" });
      press(19);
      fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
      write("10:00");
      fireEvent.click(
        screen.getByRole("button", { name: "Dar como urgencia" }),
      );
      expect(screen.getByTestId("nueva-cita")).toHaveAttribute(
        "data-urgent",
        "true",
      );
    });

    it("avisa si la hora ya ha pasado y deja darla igualmente", () => {
      renderAgenda([], { practitioners, practitionerId: "doc" });
      press(14);
      fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
      write("10:40");
      expect(screen.queryByTestId("nueva-cita")).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(
        "Esa hora ya ha pasado.",
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Dar la cita igualmente" }),
      );
      const booking = screen.getByTestId("nueva-cita");
      expect(booking).toHaveAttribute("data-time", "10:40");
      expect(booking).toHaveAttribute("data-urgent", "false");
    });
  });

  it("con todos, otra hora solo ofrece a quien esté libre", () => {
    renderAgenda([cita("1", "17")], { practitioners });
    press(17);
    fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
    fireEvent.change(screen.getByLabelText("Otra hora"), {
      target: { value: "10:10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Elegir" }));
    expect(screen.getByTestId("nueva-cita")).toHaveAttribute(
      "data-practitioner",
      "otro",
    );
  });

  it("al pulsar una abre la cita con día, hora, duración y profesional", () => {
    renderAgenda([cita("1", "17", { practitionerId: "otro" })], {
      practitioners,
      practitionerId: "doc",
    });
    press(17);
    fireEvent.click(screen.getByRole("button", { name: "45 min" }));
    // La cita de las 10:00 es de otro profesional: no quita hueco a este.
    expect(slotTimes().slice(0, 3)).toEqual(["09:00", "09:45", "10:30"]);
    fireEvent.click(slot("09:45"));
    const dialog = screen.getByTestId("nueva-cita");
    expect(dialog).toHaveAttribute("data-date", "2030-01-17");
    expect(dialog).toHaveAttribute("data-time", "09:45");
    expect(dialog).toHaveAttribute("data-duration", "45");
    expect(dialog).toHaveAttribute("data-practitioner", "doc");
  });
});

describe("citas guardadas", () => {
  it("ordena por hora, atenúa las canceladas y no las cuenta", () => {
    renderAgenda([
      cita("tarde", "15", { scheduledAt: "2030-01-15T16:00:00+01:00" }),
      cita("mañana", "15", { scheduledAt: "2030-01-15T09:30:00+01:00" }),
      cita("baja", "15", {
        status: "cancelled",
        scheduledAt: "2030-01-15T12:00:00+01:00",
      }),
    ]);
    expect(rows().map((r) => r.textContent!.slice(0, 5))).toEqual([
      "09:30",
      "12:00",
      "16:00",
    ]);
    expect(rows()[1]).toHaveClass("opacity-60");
    expect(tableTitle()).toHaveTextContent("(2)");
  });

  it("enlaza a la cita y a la ficha, con sus acciones", () => {
    renderAgenda([cita("7", "15")], {
      viewer: agendaViewer("profesional", "doc"),
    });
    const [row] = rows();
    expect(
      within(row).getByRole("link", { name: /^10:00, ver la cita/ }),
    ).toHaveAttribute("href", "/appointments/7");
    expect(
      within(row).getByRole("link", { name: "Paciente 7" }),
    ).toHaveAttribute("href", "/patients/p7");
    expect(within(row).getByText("Programada")).toBeInTheDocument();
    expect(screen.getByTestId("acciones-7")).toHaveAttribute(
      "data-can-delete",
      "false",
    );
  });

  it("enseña todo el mes si se pide y vuelve al día al marcar otro", () => {
    renderAgenda([cita("1", "15"), cita("2", "18")]);
    fireEvent.click(screen.getByRole("button", { name: "Ver todo el mes" }));
    expect(tableTitle()).toHaveTextContent("Citas de enero (2)");
    expect(rows()).toHaveLength(2);
    press(18);
    expect(rows()).toHaveLength(1);
    expect(screen.getByText("Paciente 2")).toBeInTheDocument();
  });

  it("solo con 'Todos' enseña el profesional", () => {
    const { unmount } = renderAgenda([cita("1", "15")], { practitioners });
    expect(within(rows()[0]).getByText("Dra. Ana Pérez")).toBeInTheDocument();
    unmount();
    renderAgenda(
      [cita("1", "15"), cita("2", "15", { practitionerId: "otro" })],
      {
        practitioners,
        practitionerId: "doc",
      },
    );
    expect(rows()).toHaveLength(1);
    expect(within(rows()[0]).queryByText("Dra. Ana Pérez")).toBeNull();
  });
});

describe("cita confirmada", () => {
  it("ocupa su hueco y sale como Confirmada", () => {
    renderAgenda([cita("1", "15", { status: "confirmed" })]);
    expect(within(rows()[0]).getByText("Confirmada")).toBeInTheDocument();
    expect(tableTitle()).toHaveTextContent("(1)");
    expect(dot(15)).toBe("free");
    expect(slotTimes()).not.toContain("10:00");
  });
});

describe("lista de profesionales", () => {
  it("sus puntos reflejan el día activo, también con otro filtrado", () => {
    renderAgenda(
      [
        cita("1", "17", {
          durationMinutes: 570,
          scheduledAt: "2030-01-17T09:00:00+01:00",
        }),
      ],
      { practitioners, practitionerId: "otro" },
    );
    const status = (name: RegExp) =>
      screen
        .getByRole("link", { name })
        .querySelector("span[title]")
        ?.getAttribute("title");
    expect(status(/Ana Pérez/)).toBe("Bastante hueco");
    press(17);
    expect(status(/Ana Pérez/)).toBe("Completo");
    expect(status(/Luis Gil/)).toBe("Bastante hueco");
  });

  it("sus enlaces conservan el día activo", () => {
    renderAgenda([], { practitioners });
    press(17);
    expect(screen.getByRole("link", { name: /Luis Gil/ })).toHaveAttribute(
      "href",
      "/appointments?date=2030-01-17&practitionerId=otro",
    );
    expect(
      screen.getByRole("link", { name: "Todos los profesionales" }),
    ).toHaveAttribute("href", "/appointments?date=2030-01-17");
  });

  it("no se enseña al usuario profesional", () => {
    renderAgenda([], { practitioners: null });
    expect(
      screen.queryByRole("link", { name: "Todos los profesionales" }),
    ).not.toBeInTheDocument();
    expect(slot("10:00")).toHaveTextContent("30 min");
  });
});

describe("horario propio de un profesional", () => {
  // Ana solo pasa consulta los jueves por la mañana y Luis está de vacaciones
  // el viernes 18.
  const propios: Schedule = {
    ...schedule,
    practitioners: [
      {
        practitionerId: "doc",
        days: [
          { weekday: 3, slots: [{ startTime: "09:00", endTime: "12:00" }] },
        ],
      },
    ],
    absences: [
      {
        practitionerId: "otro",
        startsOn: "2030-01-18",
        endsOn: "2030-01-18",
        startTime: null,
        endTime: null,
      },
    ],
  };
  const renderFor = (practitionerId?: string) =>
    renderAgenda([], { practitioners, practitionerId, schedule: propios });

  it("solo salen sus horas, y los demás días dicen por qué no hay", () => {
    renderFor("doc");
    press(17);
    expect(slotTimes()).toEqual([
      "09:00",
      "09:30",
      "10:00",
      "10:30",
      "11:00",
      "11:30",
      "12:00",
    ]);
    press(16);
    expect(
      screen.getByText("Este profesional no pasa consulta este día."),
    ).toBeInTheDocument();
    press(19);
    expect(
      screen.getByText("La clínica no atiende este día."),
    ).toBeInTheDocument();
  });

  it("una hora escrita a mano fuera de su horario no se acepta", () => {
    renderFor("doc");
    press(17);
    fireEvent.click(screen.getByRole("button", { name: "Otra hora" }));
    fireEvent.change(screen.getByLabelText("Otra hora"), {
      target: { value: "15:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Elegir" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Este profesional no está disponible a esa hora.",
    );
    expect(screen.queryByTestId("nueva-cita")).not.toBeInTheDocument();
  });

  it("con «Todos» cuenta solo a quien pasa consulta, y el punto de cada uno lo refleja", () => {
    renderFor();
    press(17);
    expect(slot("10:00")).toHaveTextContent("2 libres");
    expect(slot("15:00")).toHaveTextContent("1 libre");
    press(16);
    expect(slot("10:00")).toHaveTextContent("1 libre");
    expect(
      screen
        .getByRole("link", { name: /Ana Pérez/ })
        .querySelector("span[title]"),
    ).toHaveAttribute("title", "No pasa consulta este día");
    press(18);
    expect(
      screen.getByText("Ningún profesional pasa consulta este día."),
    ).toBeInTheDocument();
  });
});

describe("tipo de cita", () => {
  const types = [
    {
      id: "rev",
      name: "Revisión",
      durationMinutes: 15,
      practitionerIds: ["otro"],
      whatsapp: false,
    },
  ];

  it("sin catálogo no se pregunta", () => {
    renderAgenda([], { practitioners });
    expect(screen.queryByLabelText("Tipo de cita")).not.toBeInTheDocument();
  });

  it("propone su duración, deja solo a quien lo atiende y llega a la cita", () => {
    renderAgenda([], { practitioners, appointmentTypes: types });
    fireEvent.change(screen.getByLabelText("Tipo de cita"), {
      target: { value: "rev" },
    });
    expect(screen.getByText("Dura 15 min")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Ana Pérez/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Luis Gil/ })).toBeInTheDocument();
    fireEvent.click(slot("10:00"));
    const nueva = screen.getByTestId("nueva-cita");
    expect(nueva).toHaveAttribute("data-type", "rev");
    expect(nueva).toHaveAttribute("data-duration", "15");
    expect(nueva).toHaveAttribute("data-options", "otro");
  });

  it("con un tipo elegido no se pregunta aparte la duración: cambiarla se pide", () => {
    renderAgenda([], { appointmentTypes: types });
    press(17);
    const type = screen.getByLabelText("Tipo de cita");
    expect(screen.getByLabelText("Duración en minutos")).toBeInTheDocument();
    fireEvent.change(type, { target: { value: "rev" } });
    expect(screen.queryByLabelText("Duración en minutos")).toBeNull();
    expect(screen.queryByRole("button", { name: "30 min" })).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Cambiar la duración" }),
    );
    // El cursor sigue donde estaba el botón.
    expect(screen.getByRole("button", { name: "15 min" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "30 min" }));
    expect(slotTimes().slice(0, 2)).toEqual(["09:00", "09:30"]);
    expect(
      screen.getByText("Por defecto, «Revisión» dura 15 min."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Volver a 15 min" }));
    expect(slotTimes().slice(0, 2)).toEqual(["09:00", "09:15"]);
    expect(screen.getByText("Dura 15 min")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cambiar la duración" }),
    ).toHaveFocus();
    // Sin tipo, la de la clínica: no se quedan los minutos del que se quitó.
    fireEvent.change(type, { target: { value: "" } });
    expect(screen.getByLabelText("Duración en minutos")).toHaveValue(30);
    expect(slotTimes().slice(0, 2)).toEqual(["09:00", "09:30"]);
  });

  it("con un profesional que no lo atiende, lo dice en vez de dar horas", () => {
    renderAgenda([], {
      practitioners,
      practitionerId: "doc",
      appointmentTypes: types,
    });
    fireEvent.change(screen.getByLabelText("Tipo de cita"), {
      target: { value: "rev" },
    });
    expect(
      screen.getByText("Este profesional no atiende «Revisión»."),
    ).toBeInTheDocument();
    expect(slotTimes()).toEqual([]);
  });
});
