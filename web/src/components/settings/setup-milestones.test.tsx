import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupState } from "@/lib/types";
import { SetupMilestones } from "./setup-milestones";

const { review } = vi.hoisted(() => ({ review: vi.fn() }));
vi.mock("@/lib/actions/settings", () => ({ setSetupReviewAction: review }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
beforeEach(() => {
  review.mockReset();
  review.mockResolvedValue({});
});

const state: SetupState = {
  showOnDashboard: true,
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
