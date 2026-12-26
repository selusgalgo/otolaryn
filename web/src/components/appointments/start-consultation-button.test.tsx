import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canStartConsultation } from "@/lib/start-consultation";
import { StartConsultationButton } from "./start-consultation-button";

const startConsultation = vi.fn();
vi.mock("@/lib/actions/clinical-entries", () => ({
  startConsultationFromAppointmentAction: (...args: unknown[]) =>
    startConsultation(...args),
}));
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}));

beforeEach(() => {
  startConsultation.mockReset();
  toastError.mockReset();
});

describe("StartConsultationButton (Inicio y detalle de la cita)", () => {
  it("abre la consulta de la cita; la acción lleva a ella", async () => {
    startConsultation.mockResolvedValue(undefined);
    render(<StartConsultationButton appointmentId="a1" />);
    fireEvent.click(screen.getByRole("button", { name: "Iniciar consulta" }));
    await waitFor(() => expect(startConsultation).toHaveBeenCalledWith("a1"));
    expect(toastError).not.toHaveBeenCalled();
  });

  // Una cita completada ofrecía «Iniciar consulta» y abría la ya firmada.
  it("dice «Seguir consulta» con un borrador y «Ver consulta» si ya está firmada", () => {
    const { rerender } = render(
      <StartConsultationButton
        appointmentId="a1"
        consultationStatus="borrador"
      />,
    );
    expect(
      screen.getByRole("button", { name: "Seguir consulta" }),
    ).toBeInTheDocument();
    for (const status of ["firmada", "historica"] as const) {
      rerender(
        <StartConsultationButton
          appointmentId="a1"
          consultationStatus={status}
        />,
      );
      expect(
        screen.getByRole("button", { name: "Ver consulta" }),
      ).toBeInTheDocument();
    }
    rerender(
      <StartConsultationButton appointmentId="a1" consultationStatus={null} />,
    );
    expect(
      screen.getByRole("button", { name: "Iniciar consulta" }),
    ).toBeInTheDocument();
  });

  it("si el servidor lo rechaza, avisa con su motivo", async () => {
    startConsultation.mockResolvedValue({
      error:
        "No se puede iniciar la consulta de una cita cancelada o no presentada",
    });
    render(<StartConsultationButton appointmentId="a1" />);
    fireEvent.click(screen.getByRole("button", { name: "Iniciar consulta" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "No se puede iniciar la consulta de una cita cancelada o no presentada",
      ),
    );
    expect(
      screen.getByRole("button", { name: "Iniciar consulta" }),
    ).toBeEnabled();
  });
});

describe("canStartConsultation", () => {
  it("toda cita salvo las canceladas y las no presentadas", () => {
    expect(canStartConsultation({ status: "scheduled" })).toBe(true);
    expect(canStartConsultation({ status: "confirmed" })).toBe(true);
    expect(canStartConsultation({ status: "completed" })).toBe(true);
    expect(canStartConsultation({ status: "cancelled" })).toBe(false);
    expect(canStartConsultation({ status: "no_show" })).toBe(false);
  });
});
