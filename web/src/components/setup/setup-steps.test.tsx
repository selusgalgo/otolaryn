import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupSteps } from "@/lib/setup-assistant";
import type { SetupState } from "@/lib/types";
import { AppointmentTypesStep } from "./appointment-types-step";
import { ClinicStep } from "./clinic-step";
import { SetupProgress } from "./setup-progress";
import { SummaryStep } from "./summary-step";
import { TeamStep } from "./team-step";

const { push, actions } = vi.hoisted(() => ({
  push: vi.fn(),
  actions: {
    saveClinicStepAction: vi.fn(),
    saveTeamStepAction: vi.fn(),
    saveProposedTypesAction: vi.fn(),
    confirmSetupStepAction: vi.fn(),
    leaveSetupAction: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/actions/setup-assistant", () => actions);
vi.mock("@/lib/actions/settings", () => ({}));
vi.mock("@/lib/actions/users", () => ({ createUserAction: vi.fn() }));

const next = () => screen.getByRole("button", { name: "Guardar y continuar" });

beforeEach(() => {
  push.mockReset();
  for (const action of Object.values(actions)) {
    action.mockReset();
    action.mockResolvedValue({ success: true });
  }
});

describe("asistente de configuración", () => {
  it("dice en qué paso se está y cuáles están revisados", () => {
    const steps = setupSteps(1);
    render(
      <SetupProgress steps={steps} current={steps[1]} confirmed={["clinic"]} />,
    );
    expect(screen.getByText("Paso 2 de 6")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Quién pasa consulta" }),
    ).toBeInTheDocument();
    // Para quien usa teclado o lector de pantalla.
    expect(
      screen.getByRole("heading", { name: "Quién pasa consulta" }),
    ).toHaveFocus();
    const [first, second] = screen.getAllByRole("link");
    expect(first).toHaveTextContent("Paso 1: Tu clínica (revisado)");
    expect(second).toHaveAttribute("aria-current", "step");
  });

  it("«Solo yo» pide el tratamiento antes de guardar y luego pasa al horario", async () => {
    render(
      <TeamStep
        iPractice={false}
        otherPractitioners={[]}
        staff={[]}
        links={{ previous: "clinic", next: "hours" }}
      />,
    );
    fireEvent.click(next());
    expect(screen.getByRole("alert")).toHaveTextContent("Elige quién");
    fireEvent.click(screen.getByRole("radio", { name: /Solo yo/ }));
    fireEvent.click(next());
    expect(screen.getByRole("alert")).toHaveTextContent("tratamiento");
    expect(actions.saveTeamStepAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: /Dra\./ }));
    fireEvent.click(next());
    await waitFor(() => expect(push).toHaveBeenCalledWith("/setup?step=hours"));
    expect(actions.saveTeamStepAction).toHaveBeenCalledWith("solo", "Dra.");
  });

  it("si hay que añadir a otros, no sigue sin ninguno", () => {
    render(
      <TeamStep
        iPractice={false}
        otherPractitioners={[]}
        staff={[]}
        links={{ next: "hours" }}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /Yo no/ }));
    expect(
      screen.getByRole("button", { name: "Añadir profesional" }),
    ).toBeInTheDocument();
    fireEvent.click(next());
    expect(screen.getByRole("alert")).toHaveTextContent("Añade al menos");
    expect(actions.saveTeamStepAction).not.toHaveBeenCalled();
  });

  it("propone dos tipos de cita, que se cambian o se quitan antes de crearlos", async () => {
    render(
      <AppointmentTypesStep
        types={[]}
        practitioners={[]}
        links={{ next: "consultation" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Quitar Revisión" }));
    fireEvent.change(screen.getByLabelText(/Minutos/), {
      target: { value: "45" },
    });
    expect(actions.saveProposedTypesAction).not.toHaveBeenCalled();
    fireEvent.click(next());
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/setup?step=consultation"),
    );
    expect(actions.saveProposedTypesAction).toHaveBeenCalledWith([
      { name: "Primera visita", durationMinutes: 45 },
    ]);
  });

  it("un error en lo opcional de la clínica despliega el bloque y no avanza", async () => {
    actions.saveClinicStepAction.mockResolvedValue({
      error: "El CIF no es válido",
    });
    const { container } = render(
      <ClinicStep
        profile={{
          name: "Clínica",
          tagline: null,
          address: null,
          phone: null,
          taxId: "B1",
          email: null,
          website: null,
          healthRegistryNumber: null,
          logo: null,
        }}
        links={{ next: "team" }}
      />,
    );
    const extra = container.querySelector("details")!;
    expect(extra.open).toBe(false);
    fireEvent.click(next());
    expect(await screen.findByRole("alert")).toHaveTextContent("CIF");
    await waitFor(() => expect(extra.open).toBe(true));
    expect(push).not.toHaveBeenCalled();
  });

  it("el resumen lleva a lo que falta y no se da por terminado sin poder dar citas", async () => {
    const setup = (ready: boolean): SetupState => ({
      showOnDashboard: true,
      assistant: { status: "pending", confirmedSteps: [] },
      milestones: [
        {
          key: "agenda",
          title: "Lista para dar citas",
          optional: false,
          status: ready ? "done" : "in_progress",
          items: [
            {
              key: "clinic-hours",
              label: "Horario de la clínica",
              done: ready,
              required: true,
              href: "/settings#clinic-hours",
            },
          ],
        },
      ],
    });
    const { rerender } = render(
      <SummaryStep setup={setup(false)} lines={[]} />,
    );
    expect(
      screen.getByRole("link", { name: "Horario de la clínica" }),
    ).toHaveAttribute("href", "/setup?step=hours");
    expect(screen.queryByRole("button", { name: /primera cita/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ir a Inicio" }));
    await waitFor(() =>
      expect(actions.leaveSetupAction).toHaveBeenCalledWith(
        "later",
        "/dashboard",
      ),
    );

    rerender(<SummaryStep setup={setup(true)} lines={[]} />);
    const first = screen.getByRole("button", { name: "Dar la primera cita" });
    await waitFor(() => expect(first).toBeEnabled());
    fireEvent.click(first);
    await waitFor(() =>
      expect(actions.leaveSetupAction).toHaveBeenLastCalledWith(
        "done",
        "/appointments",
      ),
    );
  });
});
