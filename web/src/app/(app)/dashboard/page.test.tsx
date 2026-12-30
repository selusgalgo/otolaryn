import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Appointment, Me, SetupState } from "@/lib/types";
import DashboardPage from "./page";

const { api, user } = vi.hoisted(() => ({
  api: vi.fn(),
  user: { me: {} as Me },
}));
vi.mock("@/lib/api", () => ({ apiFetch: api, ApiError: class {} }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => user.me }));
vi.mock("@/lib/session", () => ({ getSessionToken: async () => "token" }));
vi.mock("@/lib/jwt", () => ({ decodeJwtClaims: () => ({ sub: "yo" }) }));
vi.mock("@/lib/insurance", () => ({ getInsuranceOptions: async () => [] }));
vi.mock("@/lib/antecedentes", () => ({
  getActiveAntecedenteTypes: async () => [],
}));
vi.mock("@/lib/actions/appointments", () => ({
  updateAppointmentAction: vi.fn(),
  cancelAppointmentInPlaceAction: vi.fn(),
  deleteAppointmentInPlaceAction: vi.fn(),
  setAppointmentStatusAction: vi.fn(),
}));
vi.mock("@/lib/actions/clinical-entries", () => ({}));
vi.mock("@/lib/actions/patients", () => ({ createPatientAction: vi.fn() }));
vi.mock("@/lib/actions/settings", () => ({}));
vi.mock("@/lib/actions/users", () => ({}));
// El gráfico pide ocho semanas de citas aparte, dentro de un <Suspense>: aquí
// se sustituye por una marca con lo que la página le pasa.
vi.mock("@/components/dashboard/busy-hours-section", () => ({
  BusyHoursSection: (props: {
    own: boolean;
    whatsapp: boolean;
    practitionerId?: string;
  }) => (
    <div
      data-testid="horas"
      data-own={String(props.own)}
      data-whatsapp={String(props.whatsapp)}
      data-practitioner={props.practitionerId ?? ""}
    />
  ),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const TODAY = "2030-01-15";
const cita = (
  id: string,
  time: string,
  practitionerId: string,
  extra: Partial<Appointment> = {},
): Appointment => ({
  id,
  tenantId: "t",
  createdAt: "",
  scheduledAt: `${TODAY}T${time}:00+01:00`,
  durationMinutes: 30,
  status: "scheduled",
  patientId: `p${id}`,
  patientName: `Paciente ${id}`,
  practitionerId,
  practitionerName: practitionerId,
  practitionerHonorific: "Dra.",
  notes: null,
  outOfHoursUrgent: false,
  appointmentTypeId: null,
  ...extra,
});
const draft = (id: string, practitionerUserId: string) => ({
  id,
  patientId: `p${id}`,
  patientName: `Paciente ${id}`,
  authorUserId: practitionerUserId,
  practitionerUserId,
  practitionerName: practitionerUserId,
  practitionerHonorific: "Dra.",
  visitDate: "2030-01-09T10:00:00Z",
  chiefComplaint: "Motivo",
  status: "borrador",
});

const setup: SetupState = {
  showOnDashboard: true,
  assistant: { status: "later", confirmedSteps: [] },
  milestones: [
    {
      key: "agenda",
      title: "",
      optional: false,
      status: "done",
      items: [
        {
          key: "clinic-hours",
          label: "Horario",
          href: "",
          required: true,
          done: true,
        },
      ],
    },
    {
      key: "consultation",
      title: "",
      optional: false,
      status: "in_progress",
      items: [
        {
          key: "pdf",
          label: "Datos para los PDF",
          href: "/settings/clinic-profile",
          required: true,
          done: false,
        },
      ],
    },
  ],
};

// Lo que responde la API. La lista de citas aplica el filtro por profesional,
// como la de verdad.
let appointments: Appointment[];
let patients: number;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00+01:00`));
  patients = 3;
  appointments = [cita("otra", "10:15", "otra"), cita("mia", "11:30", "yo")];
  api.mockReset();
  api.mockImplementation(async (path: string) => {
    const url = new URL(path, "http://api");
    switch (url.pathname) {
      case "/dashboard/today":
        return {
          appointments: user.me.role === "profesional" ? [] : appointments,
          clinicalEntries: user.me.role === "recepcion" ? null : [],
          drafts:
            user.me.role === "recepcion"
              ? null
              : [draft("1", "otra"), draft("2", "otra"), draft("3", "yo")],
          lastVisits: {},
        };
      case "/appointments": {
        const id = url.searchParams.get("practitionerId");
        const data = appointments.filter((a) => !id || a.practitionerId === id);
        return { data, total: data.length, page: 1, pageSize: 100 };
      }
      case "/patients":
        return { data: [], total: patients, page: 1, pageSize: 1 };
      case "/users":
        return ["yo", "otra"].map((id) => ({
          id,
          firstName: id,
          lastName: "",
          honorific: "Dra.",
        }));
      case "/settings/schedule":
        return {
          days: Array.from({ length: 7 }, (_, weekday) => ({
            weekday,
            slots: [{ startTime: "09:00", endTime: "13:00" }],
          })),
        };
      case "/appointments/unclosed":
        return { total: 0, data: [] };
      case "/appointments/outside-schedule":
        return [];
      case "/settings/setup-status":
        return setup;
      case "/whatsapp-booking/feature-status":
        return { enabled: true };
      case "/whatsapp-booking/activity/unread":
        return { count: 2 };
      case "/settings/appointment-defaults":
        return { defaultDurationMinutes: 30, durationOptions: [30] };
      default:
        return [];
    }
  });
});
afterEach(() => {
  vi.useRealTimers();
});

const inicio = async (me: Partial<Me>, view?: string) => {
  user.me = {
    firstName: "Elena",
    lastName: "Ruiz",
    honorific: "Dra.",
    agendaAccess: true,
    staffFunction: null,
    role: "admin",
    ...me,
  } as Me;
  render(await DashboardPage({ searchParams: Promise.resolve({ view }) }));
};
const paths = () => api.mock.calls.map(([path]) => path as string);

const figures = () =>
  within(screen.getByRole("list", { name: "Resumen de hoy" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("Inicio de un administrador que pasa consulta", () => {
  const me = { role: "admin", staffFunction: "profesional" } as const;

  // El encabezado decía la hora de la cita de otro médico.
  it("«la próxima a las» es la de su cita, no la de otro médico", async () => {
    await inicio(me);
    expect(figures()[0]).toBe("Citas de hoy1La próxima, a las 11:30");
    expect(screen.getByRole("region", { name: /Paciente mia/ })).toBeVisible();
    expect(screen.queryByText("Paciente otra")).not.toBeInTheDocument();
  });

  // Contaba los de todos, aunque solo los firma su responsable.
  it("«por firmar» cuenta solo sus borradores", async () => {
    await inicio(me);
    // Con uno solo, la cifra lleva a firmarlo.
    expect(
      screen.getByRole("link", { name: /^Borradores por firmar\s*1/ }),
    ).toHaveAttribute("href", "/patients/p3/clinical-entries/3");
    expect(screen.getByText("Borradores pendientes")).toBeInTheDocument();
    expect(paths()).toContain("/appointments/unclosed?practitionerId=yo");
  });

  it("en «Toda la clínica» están los de todos, por médico, y la configuración", async () => {
    await inicio(me, "clinic");
    expect(
      screen.getByRole("region", { name: "Dra. otra (2)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^Borradores sin firmar\s*3/ }),
    ).toHaveAttribute("href", "#borradores");
    expect(screen.getByText("Paciente otra")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Configuración de la clínica" }),
    ).toHaveTextContent("50 %");
    expect(paths()).toContain("/appointments/unclosed");
  });
});

const before = (first: HTMLElement, second: HTMLElement) =>
  Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );

describe("Las cifras y lo destacado de Inicio", () => {
  it("en «Mis pacientes»: sus citas, su sala de espera y sus borradores, sin WhatsApp", async () => {
    await inicio({ staffFunction: "profesional" });
    expect(figures()).toEqual([
      "Citas de hoy1La próxima, a las 11:30",
      "En sala de espera0",
      "Borradores por firmar1El más antiguo, del 9 de enero",
    ]);
    // Lo destacado es su paciente siguiente, antes que el resto.
    const next = screen.getByRole("region", { name: /Paciente mia/ });
    expect(next).toHaveClass("bg-nav");
    expect(before(next, screen.getByText("Borradores pendientes"))).toBe(true);
    expect(screen.getByTestId("horas")).toHaveAttribute("data-own", "true");
    expect(screen.getByTestId("horas")).toHaveAttribute(
      "data-practitioner",
      "yo",
    );
    expect(screen.getByTestId("horas")).toHaveAttribute(
      "data-whatsapp",
      "false",
    );
  });

  it("en «Toda la clínica»: todo, y destacan los borradores sin firmar", async () => {
    appointments = [
      cita("otra", "10:15", "otra", { status: "arrived" }),
      cita("mia", "09:00", "yo", { status: "completed" }),
      cita("fuera", "12:00", "yo", { status: "cancelled" }),
    ];
    await inicio({ staffFunction: "profesional" }, "clinic");
    expect(figures()).toEqual([
      "Citas de hoy21 atendida",
      "En sala de espera1",
      "Borradores sin firmar3",
      "WhatsApp sin leer2Novedades de reservas",
    ]);
    const spot = screen.getByRole("region", {
      name: "Hay una consulta sin firmar desde el 9 de enero",
    });
    expect(
      within(spot).getByRole("link", { name: "Ver el borrador" }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/patients\/[^/]+\/clinical-entries\/[^/]+$/),
    );
    expect(
      before(spot, screen.getByRole("list", { name: "Profesionales hoy" })),
    ).toBe(true);
    expect(screen.getByText("Accesos rápidos")).toBeVisible();
    expect(screen.getByTestId("horas")).toHaveAttribute("data-own", "false");
    expect(screen.getByTestId("horas")).toHaveAttribute(
      "data-whatsapp",
      "true",
    );
  });

  it("en «Recepción»: sin borradores, y destacan las novedades de WhatsApp", async () => {
    await inicio({ role: "recepcion" });
    expect(figures()).toEqual([
      "Citas de hoy2La próxima, a las 10:15",
      "En sala de espera0",
      "WhatsApp sin leer2Novedades de reservas",
    ]);
    const spot = screen.getByRole("region", {
      name: "Hay novedades de WhatsApp sin revisar",
    });
    expect(
      within(spot).getByRole("link", { name: "Ver novedades" }),
    ).toHaveAttribute("href", "/appointments/whatsapp");
    expect(before(spot, screen.getByText("Pacientes de hoy"))).toBe(true);
  });

  // Revisión de UX (bloque E1): los borradores salían en la cifra, en la
  // tarjeta azul, en «pendiente» y en la lista.
  it("lo que ya cuenta una cifra no se repite en «pendiente» ni en el saludo", async () => {
    await inicio({ staffFunction: "profesional" }, "clinic");
    const page = document.body.textContent ?? "";
    expect(page).not.toMatch(/3 borradores/);
    expect(page).not.toMatch(/2 novedades/);
    expect(page).not.toMatch(/citas en la clínica/);
    expect(page).not.toContain("No hay nada pendiente.");
  });

  // Revisión de UX (bloque E2): parecían pulsables y no lo eran.
  it("cada cifra lleva a lo que cuenta", async () => {
    await inicio({ role: "recepcion" });
    const links = within(
      screen.getByRole("list", { name: "Resumen de hoy" }),
    ).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      expect.stringMatching(/^\/appointments\?date=2030-01-15&view=day$/),
      "#pacientes-de-hoy",
      "/appointments/whatsapp",
    ]);
    expect(document.getElementById("pacientes-de-hoy")).not.toBeNull();
  });

  it("sin nada que destacar no hay tarjeta azul, y sin WhatsApp no hay su cifra", async () => {
    const answer = api.getMockImplementation()!;
    api.mockImplementation(async (path: string) =>
      path.startsWith("/whatsapp-booking/feature-status")
        ? { enabled: false }
        : answer(path),
    );
    await inicio({ role: "recepcion" });
    expect(figures()).toEqual([
      "Citas de hoy2La próxima, a las 10:15",
      "En sala de espera0",
    ]);
    expect(screen.queryByRole("region", { name: /WhatsApp/ })).toBeNull();
    expect(screen.getByTestId("horas")).toHaveAttribute(
      "data-whatsapp",
      "false",
    );
  });

  it("un profesional sin acceso a la Agenda no ve cifras de citas ni el gráfico", async () => {
    await inicio({ role: "profesional", agendaAccess: false });
    expect(screen.queryByRole("list", { name: "Resumen de hoy" })).toBeNull();
    expect(screen.queryByTestId("horas")).toBeNull();
    expect(paths().some((path) => path.startsWith("/appointments?"))).toBe(
      false,
    );
  });
});

describe("Inicio de los demás", () => {
  it("un administrador que no pasa consulta ve la clínica, sin elegir", async () => {
    await inicio({ role: "admin" });
    expect(screen.queryByText("Mis pacientes")).not.toBeInTheDocument();
    expect(screen.getByText("Accesos rápidos")).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("list", { name: "Profesionales hoy" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(2);
  });

  it("recepción: el buscador, los huecos con su médico y WhatsApp, sin nada clínico ni de configuración", async () => {
    await inicio({ role: "recepcion" });
    expect(
      screen.getByRole("searchbox", { name: "Buscar paciente" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^WhatsApp sin leer\s*2/ }),
    ).toHaveAttribute("href", "/appointments/whatsapp");
    expect(
      screen.getByRole("button", {
        name: "Dar cita a las 10:00 con Dra. yo",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/borrador/i)).not.toBeInTheDocument();
    expect(paths()).not.toContain("/settings/setup-status");
  });

  it("un profesional sin acceso a la Agenda sigue teniendo sus consultas y borradores", async () => {
    await inicio({ role: "profesional", agendaAccess: false });
    expect(screen.getByText("Consultas de hoy")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^1 borrador por firmar/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Próximos 7 días")).not.toBeInTheDocument();
    expect(paths().some((p) => p.startsWith("/appointments"))).toBe(false);
  });

  it("una clínica sin pacientes empieza por la configuración y los primeros pasos", async () => {
    appointments = [];
    patients = 0;
    await inicio({ role: "admin", staffFunction: "profesional" });
    expect(screen.getByText(/Vamos a preparar tu clínica/)).toBeInTheDocument();
    expect(screen.getByText("Tus primeros pasos")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ocultar los pasos" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Hoy no tienes citas")).not.toBeInTheDocument();
  });
});
