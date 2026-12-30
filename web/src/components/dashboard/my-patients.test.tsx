import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MyPatients } from "./my-patients";
import { agendaViewer } from "@/lib/appointment-next-step";
import type { AgendaAppointment } from "@/lib/types";

vi.mock("@/lib/actions/appointments", () => ({
  updateAppointmentAction: vi.fn(),
  cancelAppointmentInPlaceAction: vi.fn(),
  deleteAppointmentInPlaceAction: vi.fn(),
  setAppointmentStatusAction: vi.fn(),
  getAppointmentPatientAction: vi.fn(() => new Promise(() => {})),
}));
vi.mock("@/lib/actions/clinical-entries", () => ({}));
vi.mock("@/components/appointments/appointment-form", () => ({
  AppointmentForm: () => null,
}));

const cita = (
  id: string,
  time: string,
  extra: Partial<AgendaAppointment> = {},
): AgendaAppointment => ({
  id,
  scheduledAt: `2030-01-15T${time}:00+01:00`,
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

function renderMine(
  appointments: AgendaAppointment[],
  lastVisits: Record<string, string | null> | null = {},
) {
  return render(
    <MyPatients
      appointments={appointments}
      lastVisits={lastVisits}
      tools={{
        viewer: agendaViewer("profesional", "ana"),
        todayKey: "2030-01-15",
        durationOptions: [30],
      }}
      now="2030-01-15T10:00:00+01:00"
    />,
  );
}
const next = () => screen.getByRole("region", { name: /Paciente siguiente/ });
const rest = () =>
  within(screen.getByRole("list", { name: "Tus citas de hoy" }))
    .getAllByRole("listitem")
    .map((li) => within(li).getByText(/^Paciente/).textContent);

describe("Mis pacientes, en la rejilla de Inicio", () => {
  it("el paciente siguiente es la tarjeta destacada, con el botón principal de 44 px", () => {
    renderMine([cita("1", "10:30"), cita("2", "11:00")]);
    expect(next()).toHaveClass("bg-nav", "text-nav-foreground");
    // Va antes que la lista: es lo primero en el móvil.
    expect(
      next().compareDocumentPosition(
        screen.getByRole("list", { name: "Tus citas de hoy" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    for (const control of [
      ...within(next()).getAllByRole("button"),
      ...within(next()).getAllByRole("link"),
    ])
      expect(control).toHaveClass("h-11");
  });
});

describe("Mis pacientes", () => {
  it("arriba, quien ya espera, con su motivo y el botón de empezar", () => {
    renderMine([
      cita("1", "09:00", { status: "completed" }),
      cita("2", "10:30"),
      cita("3", "10:15", {
        status: "arrived",
        notes: "Dolor de oído",
        appointmentTypeName: "Primera visita",
      }),
    ]);
    expect(next()).toHaveTextContent("Ya está esperando · cita a las 10:15");
    expect(next()).toHaveTextContent("Primera visita · 30 min");
    expect(next()).toHaveTextContent("Motivo: Dolor de oído");
    expect(
      within(next()).getByRole("button", {
        name: "Iniciar consulta: Paciente 3",
      }),
    ).toBeEnabled();
    expect(
      within(next()).getByRole("link", { name: "Ver ficha" }),
    ).toHaveAttribute("href", "/patients/p3");
    // No sale dos veces.
    expect(rest()).toEqual(["Paciente 1", "Paciente 2"]);
    expect(screen.getByText("1 de 3 atendidos")).toBeInTheDocument();
  });

  it("dice cuándo vino por última vez, o que es la primera", () => {
    const { rerender } = renderMine([cita("1", "10:30")], {
      p1: "2029-10-14T10:00:00Z",
    });
    expect(next()).toHaveTextContent("Última visita: 14 de octubre de 2029");
    rerender(<></>);
    renderMine([cita("1", "10:30")], { p1: null });
    expect(next()).toHaveTextContent("Sin consultas anteriores");
  });

  it("si su hora ya pasó y nadie ha marcado que llegó, lo dice", () => {
    renderMine([cita("1", "09:30"), cita("2", "10:30")]);
    expect(next()).toHaveTextContent(
      "Tenía cita a las 09:30 y no consta que haya llegado",
    );
  });

  it("«Ver cita» abre su panel sin salir de Inicio", () => {
    renderMine([cita("1", "10:30")]);
    fireEvent.click(
      within(next()).getByRole("link", {
        name: "Ver la cita de Paciente 1",
      }),
    );
    expect(
      screen.getByRole("dialog", { name: "Paciente 1" }),
    ).toBeInTheDocument();
  });

  it("al terminar lo dice, y sin citas también", () => {
    const { unmount } = renderMine([
      cita("1", "09:00", { status: "completed" }),
    ]);
    expect(screen.getByText("Has terminado por hoy")).toBeInTheDocument();
    unmount();
    renderMine([]);
    expect(screen.getByText("Hoy no tienes citas")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
