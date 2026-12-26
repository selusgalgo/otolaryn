import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookSlotDialog } from "./book-slot-dialog";
import { UnsavedChangesDialog } from "@/components/layout/unsaved-changes-dialog";
import type { Booking } from "@/lib/booking";

vi.mock("@/lib/actions/appointments", () => ({
  createAppointmentAction: vi.fn(),
  createAppointmentFromAgendaAction: vi.fn(),
}));
vi.mock("@/lib/actions/patients", () => ({
  searchPatientsAction: async () => [],
  listInsuranceOptionsAction: async () => [],
}));

const booking: Booking = {
  dateKey: "2030-01-07",
  time: "09:45",
  durationMinutes: 30,
  practitioners: [
    { id: "doc", label: "Dr. Ruiz", firstName: "Ana", lastName: "Ruiz" },
  ],
  practitionerId: "doc",
};

function renderDialog() {
  const onClose = vi.fn();
  const confirm = vi.spyOn(window, "confirm");
  render(
    <>
      <BookSlotDialog booking={booking} onClose={onClose} />
      <UnsavedChangesDialog />
    </>,
  );
  return { onClose, confirm };
}

const cancel = () =>
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

afterEach(() => vi.restoreAllMocks());

describe("Nueva cita desde la Agenda", () => {
  it("«Cancelar» sin tocar nada cierra sin preguntar", async () => {
    const { onClose, confirm } = renderDialog();
    // Un clic en un botón que no cambia nada no cuenta como cambio.
    fireEvent.click(screen.getByLabelText("Notas"));
    cancel();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByText("¿Salir sin guardar?")).not.toBeInTheDocument();
  });

  it("con cambios pregunta en el diálogo de la app, no en el del navegador", async () => {
    const { onClose, confirm } = renderDialog();
    fireEvent.change(screen.getByLabelText("Notas"), {
      target: { value: "Dolor de oído" },
    });
    cancel();

    expect(await screen.findByText("¿Salir sin guardar?")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Seguir editando" }),
    ).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    await waitFor(() =>
      expect(screen.queryByText("¿Salir sin guardar?")).not.toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Notas")).toHaveValue("Dolor de oído");

    cancel();
    fireEvent.click(
      await screen.findByRole("button", { name: "Salir sin guardar" }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("si se deshace el cambio, vuelve a cerrar sin preguntar", async () => {
    const { onClose } = renderDialog();
    const notes = screen.getByLabelText("Notas");
    fireEvent.change(notes, { target: { value: "x" } });
    fireEvent.change(notes, { target: { value: "" } });
    cancel();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByText("¿Salir sin guardar?")).not.toBeInTheDocument();
  });

  it("el foco empieza en el buscador de paciente y vuelve a la hora al cerrar", async () => {
    function Agenda() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            09:45
          </button>
          {open && (
            <BookSlotDialog booking={booking} onClose={() => setOpen(false)} />
          )}
        </>
      );
    }
    render(<Agenda />);
    const slot = screen.getByRole("button", { name: "09:45" });
    slot.focus();
    fireEvent.click(slot);
    await waitFor(() =>
      expect(screen.getByLabelText(/^Buscar paciente/)).toHaveFocus(),
    );
    cancel();
    await waitFor(() => expect(slot).toHaveFocus());
  });

  it("con varios libres, el foco empieza en elegir profesional", async () => {
    render(
      <BookSlotDialog
        booking={{
          ...booking,
          practitionerId: undefined,
          practitioners: [
            ...booking.practitioners!,
            { id: "b", label: "Dr. Gil", firstName: "Luis", lastName: "Gil" },
          ],
        }}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Profesional")).toHaveFocus(),
    );
  });
});
