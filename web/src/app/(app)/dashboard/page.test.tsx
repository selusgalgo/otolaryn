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
          href: "/settings#clinic-profile",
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

describe("Inicio de un administrador que pasa consulta", () => {
  const me = { role: "admin", staffFunction: "profesional" } as const;

  // El encabezado decía la hora de la cita de otro médico.
  it("«la próxima a las» es la de su cita, no la de otro médico", async () => {
    await inicio(me);
    expect(
      screen.getByText(/1 cita, la próxima a las 11:30/),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Paciente mia/ })).toBeVisible();
    expect(screen.queryByText("Paciente otra")).not.toBeInTheDocument();
  });

  // Contaba los de todos, aunque solo los firma su responsable.
  it("«por firmar» cuenta solo sus borradores", async () => {
    await inicio(me);
    expect(
      screen.getByRole("link", { name: /^1 borrador por firmar/ }),
    ).toHaveAttribute("href", "/patients/p3/clinical-entries/3");
    expect(screen.getByText("Borradores pendientes (1)")).toBeInTheDocument();
    expect(paths()).toContain("/appointments/unclosed?practitionerId=yo");
  });

  it("en «Toda la clínica» están los de todos, por médico, y la configuración", async () => {
    await inicio(me, "clinic");
    expect(
      screen.getByRole("link", { name: /^3 borradores sin firmar/ }),
    ).toHaveTextContent("Dra. otra: 2 · Dra. yo: 1");
    expect(screen.getByText("Paciente otra")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Configuración de la clínica" }),
    ).toHaveTextContent("50 %");
    expect(paths()).toContain("/appointments/unclosed");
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
      screen.getByRole("link", { name: /^2 novedades de WhatsApp/ }),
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
