import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RelocateActions } from "./relocate-actions";

const actions = vi.hoisted(() => ({
  load: vi.fn<(id: string) => Promise<unknown>>(),
  cancel: vi.fn<(id: string) => Promise<unknown>>(),
}));
vi.mock("@/lib/actions/appointments", () => ({
  getAppointmentToEditAction: (id: string) => actions.load(id),
  cancelAppointmentInPlaceAction: (id: string) => actions.cancel(id),
  cancelAppointmentAction: vi.fn(),
  updateAppointmentAction: vi.fn(),
}));
const form = vi.hoisted(() => vi.fn<(props: unknown) => null>(() => null));
vi.mock("@/components/appointments/appointment-form", () => ({
  AppointmentForm: form,
}));

beforeEach(() => {
  actions.load.mockReset();
  actions.cancel.mockReset();
  form.mockClear();
});

const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("recolocar una cita desde la lista", () => {
  it("«Cambiar hora» abre la cita directamente en los huecos libres", async () => {
    actions.load.mockResolvedValue({
      data: {
        appointment: { id: "c1", scheduledAt: "2030-08-05T08:00:00.000Z" },
        practitioners: [],
        durationOptions: [30],
        appointmentTypes: [],
      },
    });
    render(<RelocateActions appointmentId="c1" patientName="Eva Ruiz" />);
    press("Cambiar hora de la cita de Eva Ruiz");
    expect(
      await screen.findByRole("dialog", { name: "Editar cita" }),
    ).toBeInTheDocument();
    expect(actions.load).toHaveBeenCalledWith("c1");
    expect(form.mock.calls[0][0]).toMatchObject({
      startWithSlots: true,
      confirmationPatientName: "Eva Ruiz",
      durationOptions: [30],
    });
  });

  it("si no se puede abrir, lo dice en su fila", async () => {
    actions.load.mockResolvedValue({ error: "No se ha podido abrir la cita." });
    render(<RelocateActions appointmentId="c1" patientName="Eva Ruiz" />);
    press("Cambiar hora de la cita de Eva Ruiz");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se ha podido abrir la cita.",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("cancelar pide confirmación y, si falla, el diálogo sigue abierto", async () => {
    actions.cancel.mockResolvedValueOnce({ error: "La cita ya no existe." });
    actions.cancel.mockResolvedValueOnce({ success: true });
    render(<RelocateActions appointmentId="c1" patientName="Eva Ruiz" />);
    press("Cancelar cita de Eva Ruiz");
    expect(actions.cancel).not.toHaveBeenCalled();
    press("Confirmar cancelación");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La cita ya no existe.",
    );
    // El error sale un instante antes de que el botón deje de decir
    // «Cancelando...».
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirmar cancelación" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.cancel).toHaveBeenCalledTimes(2);
  });

  it("con el paciente de baja solo se puede cancelar", () => {
    render(<RelocateActions appointmentId="c1" />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Cancelar cita" }),
    ).toBeInTheDocument();
  });
});
