import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupState } from "@/lib/types";
import { SetupMilestones } from "./setup-milestones";

const { review, practice } = vi.hoisted(() => ({
  review: vi.fn(),
  practice: vi.fn(),
}));
vi.mock("@/lib/actions/users", () => ({ startPracticingAction: practice }));
vi.mock("@/lib/actions/settings", () => ({ setSetupReviewAction: review }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
beforeEach(() => {
  review.mockReset();
  review.mockResolvedValue({});
  practice.mockReset();
  practice.mockResolvedValue({});
});

const state: SetupState = {
  showOnDashboard: true,
  assistant: { status: null, confirmedSteps: [] },
  milestones: [
    {
      key: "agenda",
      title: "Lista para dar citas",
      optional: false,
      status: "done",
      items: [
        {
          key: "clinic-hours",
          label: "Horario de la clínica",
          done: true,
          required: true,
          href: "/settings#clinic-hours",
        },
      ],
    },
    {
      key: "consultation",
      title: "Lista para pasar consulta",
      optional: false,
      status: "in_progress",
      items: [
        {
          key: "pdf",
          label: "Nombre, dirección y teléfono para los PDF",
          done: false,
          required: true,
          href: "/settings#clinic-profile",
          hint: "Falta: dirección.",
        },
        {
          key: "antecedentes",
          label: "Antecedentes revisados",
          done: false,
          required: true,
          href: "/settings#antecedentes",
          manual: true,
        },
        {
          key: "insurers",
          label: "Aseguradoras revisadas",
          done: true,
          required: true,
          href: "/settings#insurance",
          manual: true,
          reviewedAt: "2026-12-01T10:00:00Z",
          reviewedBy: "Ana Gil",
        },
      ],
    },
  ],
};

describe("puesta en marcha", () => {
  // La tercera columna quedaba vacía sin el bloque de WhatsApp.
  it("dos bloques se reparten el ancho a mitades; tres, en tres columnas", () => {
    const { container, rerender } = render(<SetupMilestones state={state} />);
    expect(container.firstChild).toHaveClass("md:grid-cols-2");
    expect(container.firstChild).not.toHaveClass("xl:grid-cols-3");
    const third = { ...state.milestones[0], key: "whatsapp" as const };
    rerender(
      <SetupMilestones
        state={{ ...state, milestones: [...state.milestones, third] }}
      />,
    );
    expect(container.firstChild).toHaveClass("xl:grid-cols-3");
  });

  it("cada hito dice su estado, qué falta y enlaza a la sección exacta", () => {
    render(<SetupMilestones state={state} />);
    const consultation = screen.getByRole("region", {
      name: "Lista para pasar consulta",
    });
    expect(consultation).toHaveTextContent("En curso");
    expect(consultation).toHaveTextContent("Falta: dirección.");
    expect(
      within(consultation).getByRole("link", {
        name: "Ir a: Nombre, dirección y teléfono para los PDF",
      }),
    ).toHaveAttribute("href", "/settings#clinic-profile");
    expect(consultation).toHaveTextContent(
      "Revisado el 1 dic 2026 por Ana Gil.",
    );
  });

  it("en Inicio no detalla lo ya completado", () => {
    render(<SetupMilestones state={state} compact />);
    const agenda = screen.getByRole("region", {
      name: "Lista para dar citas",
    });
    expect(agenda).toHaveTextContent("Completado");
    expect(agenda).toHaveTextContent("Todo listo.");
    expect(agenda).not.toHaveTextContent("Horario de la clínica");
  });

  it("la revisión se marca y se desmarca a mano", async () => {
    render(<SetupMilestones state={state} />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Marcar como revisados: Antecedentes revisados",
      }),
    );
    await vi.waitFor(() =>
      expect(review).toHaveBeenCalledWith("antecedentes", true),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Desmarcar: Aseguradoras revisadas" }),
    );
    await vi.waitFor(() =>
      expect(review).toHaveBeenLastCalledWith("insurers", false),
    );
  });
});

// Una clínica con un único médico, que es quien la configura: la guía pedía
// un profesional y no decía que podía ser él mismo.
describe("«Yo paso consulta» en la puesta en marcha", () => {
  const noDoctor: SetupState = {
    showOnDashboard: true,
    assistant: { status: null, confirmedSteps: [] },
    milestones: [
      {
        key: "agenda",
        title: "Lista para dar citas",
        optional: false,
        status: "in_progress",
        items: [
          {
            key: "practitioner",
            label: "Al menos un profesional con horario",
            done: false,
            required: true,
            href: "/users",
          },
        ],
      },
    ],
  };

  it("pide el tratamiento antes de activarlo y lo guarda", async () => {
    render(<SetupMilestones state={noDoctor} canStartPracticing />);
    fireEvent.click(screen.getByRole("button", { name: "Yo paso consulta" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, paso consulta" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Elige tu tratamiento.",
    );
    expect(practice).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: "Dra. (doctora)" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, paso consulta" }));
    await vi.waitFor(() => expect(practice).toHaveBeenCalledWith("Dra."));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("no se ofrece a quien ya pasa consulta", () => {
    render(<SetupMilestones state={noDoctor} />);
    expect(
      screen.queryByRole("button", { name: "Yo paso consulta" }),
    ).toBeNull();
  });
});
