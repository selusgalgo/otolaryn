import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PendingCard } from "./pending-card";
import type {
  AppointmentOutsideSchedule,
  UnclosedAppointments,
} from "@/lib/types";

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
const outside = [
  {
    id: "2",
    scheduledAt: "2030-01-20T10:00:00+01:00",
    patientName: "Paciente 2",
    practitionerId: "ana",
    practitionerName: "Ana Pérez",
    practitionerHonorific: "Dra.",
    status: "scheduled",
    reason: "absence",
  },
] as unknown as AppointmentOutsideSchedule[];

describe("Lo pendiente en Inicio", () => {
  it("sin nada pendiente lo dice", () => {
    render(
      <PendingCard title="Te queda por hacer" links={[]} unclosed={none} />,
    );
    expect(screen.getByText("No hay nada pendiente.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("una línea por cosa, y cada una lleva a resolverla", () => {
    render(
      <PendingCard
        title="Te queda por hacer"
        links={[
          {
            key: "drafts",
            count: 2,
            label: "borradores por firmar",
            detail: "El más antiguo, del 9 de enero",
            href: "#borradores",
            action: "Ver",
          },
        ]}
        unclosed={none}
      />,
    );
    const row = screen.getByRole("link", { name: /^2 borradores por firmar/ });
    expect(row).toHaveAttribute("href", "#borradores");
    // A la vista es una flecha, pero qué se va a hacer sigue en el nombre.
    expect(row).toHaveAccessibleName(
      "2 borradores por firmar El más antiguo, del 9 de enero Ver",
    );
    expect(within(row).getByText("Ver")).toHaveClass("sr-only");
    expect(row.querySelector("[data-slot=tint-icon]")).toHaveAttribute(
      "data-tint",
      "lilac",
    );
    expect(row).toHaveClass("min-h-14", "focus-visible:ring-2");
    expect(screen.queryByText(/sin cerrar/)).not.toBeInTheDocument();
  });

  it("las citas por recolocar se ven sin salir de Inicio", () => {
    render(
      <PendingCard title="x" links={[]} unclosed={none} outside={outside} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^1 cita por recolocar/ }),
    );
    const dialog = screen.getByRole("dialog", { name: "Citas por recolocar" });
    expect(within(dialog).getByText("Profesional ausente")).toBeInTheDocument();
    expect(within(dialog).getByText("Dra. Ana Pérez")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: /Paciente 2/ }),
    ).toHaveAttribute("href", "/appointments/2");
  });

  it("al cerrar el diálogo, el foco vuelve a su línea", async () => {
    render(<PendingCard title="x" links={[]} unclosed={one} />);
    const row = screen.getByRole("button", { name: /^1 cita sin cerrar/ });
    row.focus();
    fireEvent.click(row);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(row).toHaveFocus());
  });

  // Revisión de UX (bloque A3): abría con el foco en «Completada», que cierra
  // la cita de la primera fila con un Intro de más.
  it("el diálogo de citas sin cerrar abre con el foco en el título, no en «Completada»", async () => {
    render(<PendingCard title="x" links={[]} unclosed={one} />);
    fireEvent.click(screen.getByRole("button", { name: /^1 cita sin cerrar/ }));
    const dialog = screen.getByRole("dialog", { name: "Citas sin cerrar" });
    await waitFor(() =>
      expect(
        within(dialog).getByRole("heading", { name: "Citas sin cerrar" }),
      ).toHaveFocus(),
    );
    expect(
      within(dialog).getByRole("button", { name: "Completada" }),
    ).not.toHaveFocus();
  });

  it("las citas sin cerrar se cierran en un diálogo, que avisa al acabar", () => {
    const { rerender } = render(
      <PendingCard title="x" links={[]} unclosed={one} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^1 cita sin cerrar/ }));
    const dialog = screen.getByRole("dialog", { name: "Citas sin cerrar" });
    expect(
      within(dialog).getByRole("button", { name: "Completada" }),
    ).toBeInTheDocument();
    rerender(<PendingCard title="x" links={[]} unclosed={none} />);
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "No queda ninguna cita sin cerrar.",
    );
  });
});
