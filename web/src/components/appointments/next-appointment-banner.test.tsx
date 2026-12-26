import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Appointment } from "@/lib/types";
import { NextAppointmentBanner } from "./next-appointment-banner";

vi.mock("@/lib/actions/appointments", () => ({
  getBookingMonthAction: vi.fn(),
  createAppointmentFromAgendaAction: vi.fn(),
  createAppointmentAction: vi.fn(),
}));
vi.mock("@/lib/actions/patients", () => ({
  searchPatientsAction: async () => [],
  listInsuranceOptionsAction: async () => [],
}));

const show = (next: Appointment | null) =>
  render(
    <NextAppointmentBanner
      patient={{ id: "p1", name: "Ana Prueba" }}
      next={next}
      practitioners={null}
      signedBy="u1"
    />,
  );

describe("aviso tras firmar una consulta", () => {
  it("sin cita dada, ofrece darla", () => {
    show(null);
    expect(screen.getByRole("status")).toHaveTextContent(
      "¿Le damos ya la próxima cita?",
    );
    expect(
      screen.getByRole("button", { name: "Dar la próxima cita" }),
    ).toBeInTheDocument();
  });

  // Seguía preguntando después de darla y se podía dar dos veces.
  it("con la cita ya dada, dice cuál es y no vuelve a preguntar", () => {
    show({
      id: "a1",
      scheduledAt: "2027-01-04T09:00:00.000Z",
      appointmentTypeName: "Revisión",
    } as Appointment);
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent(
      /Próxima cita: lunes, 4 de enero.*10:00 · Revisión/,
    );
    expect(banner).not.toHaveTextContent("¿Le damos");
    expect(
      screen.getByRole("link", { name: "Ver o cambiar la cita" }),
    ).toHaveAttribute("href", "/appointments/a1");
  });
});
