import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppointmentRowActions } from "./appointment-row-actions";
import { agendaViewer } from "@/lib/appointment-next-step";
import type { AgendaAppointment } from "@/lib/types";

const cancel = vi.fn();
const remove = vi.fn();
const undoCancel = vi.fn();
vi.mock("@/lib/actions/appointments", () => ({
  cancelAppointmentInPlaceAction: (...args: unknown[]) => cancel(...args),
  undoCancelAppointmentAction: (...args: unknown[]) => undoCancel(...args),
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
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    success: (...args: unknown[]) => toastSuccess(...args),
  },
}));

const TODAY = "2030-01-15";
const appointment = {
  id: "abc-1",
  patientId: "p1",
  patientName: "Paciente 1",
  practitionerId: "ana",
  status: "scheduled",
  scheduledAt: `${TODAY}T10:00:00+01:00`,
} as AgendaAppointment;

function renderActions(
  viewer = agendaViewer("admin", "laura"),
  extra: Partial<AgendaAppointment> = {},
) {
  const view = render(
    <AppointmentRowActions
      appointment={{ ...appointment, ...extra }}
      tools={{ viewer, todayKey: TODAY, durationOptions: [15, 30] }}
    />,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: /^Más acciones/ }), {
    key: "Enter",
  });
  return view;
}
const items = () =>
  screen.getAllByRole("menuitem").map((item) => item.textContent);
const choose = (name: string) =>
  fireEvent.click(screen.getByRole("menuitem", { name }));

beforeEach(() => {
  cancel.mockReset();
  remove.mockReset();
  startConsultation.mockReset();
  toastError.mockReset();
  toastSuccess.mockReset();
  undoCancel.mockReset();
});

describe("el menú de cada cita", () => {
  it("lleva lo que no es el paso siguiente, según quién mira", () => {
    const { unmount } = renderActions(agendaViewer("recepcion", "nuria"));
    expect(items()).not.toContain("Marcar como «Ha llegado»");
    expect(items()).not.toContain("Iniciar consulta");
    expect(items()).toEqual(
      expect.arrayContaining([
        "Ver ficha del paciente",
        "Cambiar hora o datos",
        "Cancelar cita",
        "Eliminar cita",
      ]),
    );
    unmount();
    // Quien la atiende tiene la consulta en su botón, y no puede eliminar.
    renderActions(agendaViewer("profesional", "ana"));
    expect(items()).toContain("Marcar como «Ha llegado»");
    expect(items()).not.toContain("Iniciar consulta");
    expect(items()).not.toContain("Eliminar cita");
  });

  it("un administrador que no la atiende puede iniciar la consulta desde aquí", async () => {
    startConsultation.mockResolvedValue(undefined);
    renderActions();
    choose("Iniciar consulta");
    await waitFor(() =>
      expect(startConsultation).toHaveBeenCalledWith("abc-1"),
    );
    expect(toastError).not.toHaveBeenCalled();
  });

  it("si no se puede, lo dice", async () => {
    startConsultation.mockResolvedValue({
      error: "Esta cita ya tiene una consulta en curso de otro profesional",
    });
    renderActions();
    choose("Iniciar consulta");
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Esta cita ya tiene una consulta en curso de otro profesional",
      ),
    );
  });

  it("la consulta no se ofrece en citas canceladas o no presentadas", () => {
    for (const status of ["cancelled", "no_show"] as const) {
      const view = renderActions(undefined, { status });
      expect(items()).not.toContain("Iniciar consulta");
      view.unmount();
    }
  });
});

describe("una cita que aún no es", () => {
  it("no ofrece pasar consulta ni marcar estados", () => {
    renderActions(undefined, { scheduledAt: "2030-01-16T10:00:00+01:00" });
    expect(items()).toEqual([
      "Ver ficha del paciente",
      "Cambiar hora o datos",
      "Cancelar cita",
      "Eliminar cita",
    ]);
  });
});

describe("cancelar y eliminar desde la lista del día", () => {
  it("cierra el diálogo cuando la cancelación va bien", async () => {
    cancel.mockResolvedValue({ success: true });
    renderActions();
    choose("Cancelar cita");
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(cancel).toHaveBeenCalledWith("abc-1");
  });

  // Revisión de UX (bloque A4): cancelar no ofrecía «Deshacer».
  it("tras cancelar avisa con «Deshacer», que la devuelve al estado que tenía", async () => {
    cancel.mockResolvedValue({ success: true });
    undoCancel.mockResolvedValue({ success: true });
    renderActions(undefined, { status: "confirmed" });
    choose("Cancelar cita");
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
    const [message, options] = toastSuccess.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(message).toBe("Cita de Paciente 1: Cancelada.");
    expect(options.action.label).toBe("Deshacer");

    options.action.onClick();
    await waitFor(() =>
      expect(undoCancel).toHaveBeenCalledWith("abc-1", "confirmed"),
    );
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenLastCalledWith(
        "Deshecho: la cita vuelve a estar «Confirmada».",
      ),
    );
  });

  it("si deshacer no se puede (el hueco ya es de otra cita), lo dice", async () => {
    cancel.mockResolvedValue({ success: true });
    undoCancel.mockResolvedValue({ error: "Ese hueco ya está ocupado." });
    renderActions();
    choose("Cancelar cita");
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
    (
      toastSuccess.mock.calls[0][1] as { action: { onClick: () => void } }
    ).action.onClick();
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Ese hueco ya está ocupado."),
    );
  });

  it("«Eliminar cita» va aparte de «Cancelar cita», tras una línea", () => {
    renderActions();
    const remove = screen.getByRole("menuitem", { name: "Eliminar cita" });
    expect(remove.previousElementSibling).toHaveAttribute("role", "separator");
    expect(
      screen.getByRole("menuitem", { name: "Cancelar cita" })
        .previousElementSibling,
    ).not.toHaveAttribute("role", "separator");
  });

  it("muestra el error en el diálogo y lo deja abierto si falla", async () => {
    cancel.mockResolvedValue({ error: "No se pudo cancelar la cita." });
    renderActions();
    choose("Cancelar cita");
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
    choose("Eliminar cita");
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
    choose("Eliminar cita");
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
    fireEvent.keyDown(screen.getByRole("button", { name: /^Más acciones/ }), {
      key: "Enter",
    });
    choose("Eliminar cita");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
