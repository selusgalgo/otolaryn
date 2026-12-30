import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CancelAppointmentButton } from "./cancel-appointment-button";
import { DeleteAppointmentMenu } from "./delete-appointment-button";

const actions = vi.hoisted(() => ({
  cancel: vi.fn<(id: string) => Promise<unknown>>(),
  remove: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock("@/lib/actions/appointments", () => ({
  cancelAppointmentInPlaceAction: actions.cancel,
  undoCancelAppointmentAction: vi.fn(),
  deleteAppointmentAction: actions.remove,
}));
const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: vi.fn() } }));

beforeEach(() => {
  actions.cancel.mockReset();
  actions.remove.mockReset();
  toastSuccess.mockReset();
});

// Revisión de UX (bloque A4): en la ficha de la cita había dos botones rojos
// juntos, «Cancelar cita» y «Eliminar», y cancelar no ofrecía «Deshacer».
describe("cancelar y eliminar desde la ficha de la cita", () => {
  it("cancelar avisa con «Deshacer» sin salir de la página", async () => {
    actions.cancel.mockResolvedValue({ success: true });
    render(
      <CancelAppointmentButton
        id="abc-1"
        status="confirmed"
        patientName="Paciente 1"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar cita" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.cancel).toHaveBeenCalledWith("abc-1");
    expect(toastSuccess).toHaveBeenCalledWith(
      "Cita de Paciente 1: Cancelada.",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Deshacer" }),
      }),
    );
  });

  it("si falla, el error se ve en el diálogo y no se avisa de nada", async () => {
    actions.cancel.mockResolvedValue({ error: "No se pudo cancelar la cita." });
    render(<CancelAppointmentButton id="abc-1" status="scheduled" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar cita" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo cancelar la cita.",
    );
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("«Eliminar cita» no es un botón a la vista: está dentro del menú", async () => {
    actions.remove.mockResolvedValue();
    render(<DeleteAppointmentMenu id="abc-1" />);
    expect(
      screen.queryByRole("button", { name: /Eliminar/ }),
    ).not.toBeInTheDocument();

    fireEvent.keyDown(
      screen.getByRole("button", { name: "Más acciones para esta cita" }),
      { key: "Enter" },
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Eliminar cita" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirmar eliminación" }),
    );
    await waitFor(() => expect(actions.remove).toHaveBeenCalledWith("abc-1"));
  });
});
