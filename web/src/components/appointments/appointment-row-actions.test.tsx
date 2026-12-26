import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppointmentRowActions } from "./appointment-row-actions";
import type { Appointment } from "@/lib/types";

const cancel = vi.fn();
const remove = vi.fn();
vi.mock("@/lib/actions/appointments", () => ({
  cancelAppointmentInPlaceAction: (...args: unknown[]) => cancel(...args),
  deleteAppointmentInPlaceAction: (...args: unknown[]) => remove(...args),
  updateAppointmentAction: vi.fn(),
}));
vi.mock("@/components/appointments/appointment-form", () => ({
  AppointmentForm: () => null,
}));
const startConsultation = vi.fn();
vi.mock("@/lib/actions/clinical-entries", () => ({
  startConsultationFromAppointmentAction: (...args: unknown[]) =>
    startConsultation(...args),
}));
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}));

const appointment = {
  id: "abc-1",
  status: "scheduled",
} as Appointment;

function renderActions() {
  return render(
    <AppointmentRowActions
      appointment={appointment}
      durationOptions={[15, 30]}
      canDelete
    />,
  );
}

beforeEach(() => {
  cancel.mockReset();
  remove.mockReset();
  startConsultation.mockReset();
  toastError.mockReset();
});

describe("«Iniciar consulta» desde la Agenda", () => {
  function renderWith(
    props: Partial<React.ComponentProps<typeof AppointmentRowActions>>,
  ) {
    return render(
      <AppointmentRowActions
        appointment={appointment}
        durationOptions={[15, 30]}
        canDelete={false}
        {...props}
      />,
    );
  }

  it("profesionales y administradores la inician (o abren la que ya hay)", async () => {
    startConsultation.mockResolvedValue(undefined);
    renderWith({ canStartConsultation: true });
    fireEvent.click(screen.getByRole("button", { name: "Iniciar consulta" }));
    await waitFor(() =>
      expect(startConsultation).toHaveBeenCalledWith("abc-1"),
    );
    expect(toastError).not.toHaveBeenCalled();
  });

  it("con la consulta ya firmada dice «Ver consulta»; con un borrador, «Seguir consulta»", () => {
    const { unmount } = renderWith({
      canStartConsultation: true,
      appointment: {
        ...appointment,
        status: "completed",
        consultationStatus: "firmada",
      },
    });
    expect(
      screen.getByRole("button", { name: "Ver consulta" }),
    ).toBeInTheDocument();
    unmount();
    renderWith({
      canStartConsultation: true,
      appointment: { ...appointment, consultationStatus: "borrador" },
    });
    expect(
      screen.getByRole("button", { name: "Seguir consulta" }),
    ).toBeInTheDocument();
  });

  it("si no se puede, lo dice", async () => {
    startConsultation.mockResolvedValue({
      error: "Esta cita ya tiene una consulta en curso de otro profesional",
    });
    renderWith({ canStartConsultation: true });
    fireEvent.click(screen.getByRole("button", { name: "Iniciar consulta" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Esta cita ya tiene una consulta en curso de otro profesional",
      ),
    );
  });

  it("no se ofrece a Recepción ni en citas canceladas o no presentadas", () => {
    const { unmount } = renderWith({ canStartConsultation: false });
    expect(screen.queryByText("Iniciar consulta")).not.toBeInTheDocument();
    unmount();
    for (const status of ["cancelled", "no_show"] as const) {
      const view = renderWith({
        canStartConsultation: true,
        appointment: { ...appointment, status },
      });
      expect(screen.queryByText("Iniciar consulta")).not.toBeInTheDocument();
      view.unmount();
    }
  });
});

describe("cancelar y eliminar desde la lista del día", () => {
  it("cierra el diálogo cuando la cancelación va bien", async () => {
    cancel.mockResolvedValue({ success: true });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar cita" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(cancel).toHaveBeenCalledWith("abc-1");
  });

  it("muestra el error en el diálogo y lo deja abierto si falla", async () => {
    cancel.mockResolvedValue({ error: "No se pudo cancelar la cita." });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar cita" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo cancelar la cita.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("cierra el diálogo cuando la eliminación va bien", async () => {
    remove.mockResolvedValue({ success: true });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar cita" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar eliminación" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(remove).toHaveBeenCalledWith("abc-1");
  });

  it("muestra el error de la eliminación, y no lo arrastra al reabrir", async () => {
    remove.mockResolvedValue({ error: "No tienes permiso." });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar cita" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar eliminación" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No tienes permiso.",
    );
    const volver = screen.getByRole("button", { name: "Volver" });
    await waitFor(() => expect(volver).toBeEnabled());
    fireEvent.click(volver);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Eliminar cita" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
