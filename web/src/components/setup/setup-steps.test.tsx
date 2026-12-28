import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupSteps } from "@/lib/setup-assistant";
import type { ClinicProfile, SetupState } from "@/lib/types";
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

const clinic: ClinicProfile = {
  name: "Clínica",
  tagline: null,
  address: null,
  phone: null,
  taxId: null,
  email: null,
  website: null,
  healthRegistryNumber: null,
  logo: null,
};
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
      <SetupProgress
        steps={steps}
        current={steps[1]}
        confirmed={["clinic"]}
        missing={{}}
      />,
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

  it("un paso visto pero incompleto no se da por revisado y dice qué falta", () => {
    const steps = setupSteps(1);
    const missing = { clinic: ["Falta: dirección, teléfono."] };
    const { rerender } = render(
      <SetupProgress
        steps={steps}
        current={steps[1]}
        confirmed={["clinic"]}
        missing={missing}
      />,
    );
    const [first] = screen.getAllByRole("link");
    expect(first).toHaveTextContent("Paso 1: Tu clínica (faltan datos)");
    expect(first).not.toHaveTextContent("revisado");
    expect(screen.queryByText(/^Falta:/)).toBeNull();
    rerender(
      <SetupProgress
        steps={steps}
        current={steps[0]}
        confirmed={["clinic"]}
        missing={missing}
      />,
    );
    expect(screen.getByText("Falta: dirección, teléfono.")).toBeInTheDocument();
    // La primera vez, sin haber pasado por él, no se le riñe.
    rerender(
      <SetupProgress
        steps={steps}
        current={steps[0]}
        confirmed={[]}
        missing={missing}
      />,
    );
    expect(screen.queryByText(/^Falta:/)).toBeNull();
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

  it("sin dirección o teléfono deja seguir, pero avisa de lo que falta", async () => {
    const warning = vi.spyOn(toast, "warning");
    const { unmount } = render(
      <ClinicStep
        profile={{ ...clinic, address: "Calle Mayor 1" }}
        links={{ next: "team" }}
      />,
    );
    fireEvent.click(next());
    await waitFor(() => expect(push).toHaveBeenCalledWith("/setup?step=team"));
    expect(warning).toHaveBeenCalledWith(
      "Los informes y recetas saldrán sin teléfono. Puedes completar el paso «Tu clínica» cuando quieras.",
    );
    unmount();
    warning.mockClear();
    push.mockClear();
    render(
      <ClinicStep
        profile={{ ...clinic, address: "Calle Mayor 1" }}
        links={{ next: "team" }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Teléfono"), {
      target: { value: "954 000 000" },
    });
    fireEvent.click(next());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(warning).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it("un error en lo opcional de la clínica despliega el bloque y no avanza", async () => {
    actions.saveClinicStepAction.mockResolvedValue({
      error: "El CIF no es válido",
    });
    const { container } = render(
      <ClinicStep
        profile={{ ...clinic, taxId: "B1" }}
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

  it("el resumen enseña cada horario en su línea", () => {
    render(
      <SummaryStep
        setup={{
          showOnDashboard: true,
          assistant: { status: "pending", confirmedSteps: [] },
          milestones: [],
        }}
        lines={[
          {
            step: "professionals",
            label: "Horario de cada profesional",
            value: ["Dr. Luis: lunes, de 09:00 a 13:00", "Los demás, igual"],
          },
        ]}
      />,
    );
    expect(
      screen.getAllByRole("definition").map((line) => line.textContent),
    ).toEqual(["Dr. Luis: lunes, de 09:00 a 13:00", "Los demás, igual"]);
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
              href: "/settings/schedule#clinic-hours",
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
