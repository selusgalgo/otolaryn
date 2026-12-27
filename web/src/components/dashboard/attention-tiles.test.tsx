import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AttentionTiles } from "./attention-tiles";
import type { UnclosedAppointments } from "@/lib/types";

vi.mock("@/lib/actions/appointments", () => ({
  setAppointmentStatusAction: vi.fn(),
}));

const none: UnclosedAppointments = { total: 0, data: [] };
const one = {
  total: 1,
  data: [
    {
      id: "1",
      scheduledAt: "2030-01-10T10:00:00+01:00",
      status: "scheduled",
      patientName: "Paciente 1",
      practitionerName: null,
      practitionerHonorific: null,
    },
  ],
} as unknown as UnclosedAppointments;

describe("Lo pendiente en Inicio", () => {
  it("sin nada pendiente no sale", () => {
    const { container } = render(
      <AttentionTiles unclosed={none} drafts={0} setupSteps={0} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("un número por cosa, y cada uno lleva a resolverla", () => {
    render(<AttentionTiles unclosed={none} drafts={2} setupSteps={1} />);
    expect(
      screen.getByRole("link", { name: "2 borradores por firmar" }),
    ).toHaveAttribute("href", "#borradores");
    expect(
      screen.getByRole("link", { name: "1 paso de puesta en marcha" }),
    ).toHaveAttribute("href", "/settings#setup");
    expect(screen.queryByText(/sin cerrar/)).not.toBeInTheDocument();
  });

  it("al cerrar el diálogo, el foco vuelve al contador", async () => {
    render(<AttentionTiles unclosed={one} drafts={0} setupSteps={0} />);
    const tile = screen.getByRole("button", { name: "1 cita sin cerrar" });
    tile.focus();
    fireEvent.click(tile);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(tile).toHaveFocus());
  });

  it("las citas sin cerrar se cierran en un diálogo, que avisa al acabar", () => {
    const { rerender } = render(
      <AttentionTiles unclosed={one} drafts={0} setupSteps={0} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "1 cita sin cerrar" }));
    const dialog = screen.getByRole("dialog", { name: "Citas sin cerrar" });
    expect(
      within(dialog).getByRole("button", { name: "Completada" }),
    ).toBeInTheDocument();
    rerender(<AttentionTiles unclosed={none} drafts={0} setupSteps={0} />);
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "No queda ninguna cita sin cerrar.",
    );
  });
});
