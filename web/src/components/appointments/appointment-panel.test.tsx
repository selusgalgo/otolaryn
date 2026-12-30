import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppointmentPanel } from "./appointment-panel";
import { agendaViewer } from "@/lib/appointment-next-step";
import type { AgendaAppointment } from "@/lib/types";

const patient = vi.hoisted(() => vi.fn());
const cancel = vi.hoisted(() => vi.fn());
const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: vi.fn() } }));
vi.mock("@/lib/actions/appointments", () => ({
  getAppointmentPatientAction: patient,
  updateAppointmentAction: vi.fn(),
  cancelAppointmentInPlaceAction: cancel,
  deleteAppointmentInPlaceAction: vi.fn(),
}));
vi.mock("@/lib/actions/clinical-entries", () => ({}));
vi.mock("@/components/appointments/appointment-form", () => ({
  AppointmentForm: () => null,
}));

const appointment = {
  id: "1",
  patientId: "p1",
  patientName: "Paciente 1",
  practitionerId: "ana",
  practitionerName: "Ana Pérez",
  practitionerHonorific: "Dra.",
  status: "scheduled",
  scheduledAt: "2030-01-15T10:00:00+01:00",
  durationMinutes: 30,
  notes: null,
  outOfHoursUrgent: false,
  appointmentTypeId: null,
} as AgendaAppointment;

const facts = {
  phone: "600000001",
  phone2: null,
  drugAllergies: "Penicilina",
  drugAllergiesStatus: "registradas",
  drugAllergiesReviewedAt: null,
};

function Agenda({ appointments }: { appointments: AgendaAppointment[] }) {
  const { open, panel } = useAppointmentPanel(appointments, {
    viewer: agendaViewer("recepcion", "nuria"),
    todayKey: "2030-01-15",
    durationOptions: [30],
  });
  return (
    <>
      <button type="button" onClick={() => open("1")}>
        abrir
      </button>
      {panel}
    </>
  );
}

function openPanel() {
  const view = render(<Agenda appointments={[appointment]} />);
  const opener = screen.getByRole("button", { name: "abrir" });
  opener.focus();
  fireEvent.click(opener);
  return { ...view, opener };
}

beforeEach(() => {
  patient.mockReset();
  cancel.mockReset();
  toastSuccess.mockReset();
});

describe("El panel de una cita", () => {
  it("enseña las alergias y el teléfono del paciente", async () => {
    patient.mockResolvedValue({ patient: facts });
    openPanel();
    expect(await screen.findByText("Penicilina")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /600/ })).toHaveAttribute(
      "href",
      expect.stringMatching(/^tel:/),
    );
  });

  it("si no se pueden cargar las alergias, lo dice en vez de callar", async () => {
    patient.mockRejectedValue(new Error("sin conexión"));
    openPanel();
    expect(
      await screen.findByText(/No se han podido cargar/),
    ).toBeInTheDocument();
  });

  it("se cierra solo si la cita deja de estar en pantalla", async () => {
    patient.mockResolvedValue({ patient: facts });
    const { rerender } = openPanel();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    rerender(<Agenda appointments={[]} />);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  // Revisión de UX (bloque A4): tras cancelar, el panel seguía abierto sobre
  // la cita cancelada y sin forma de deshacerlo.
  it("al cancelar la cita se cierra y deja el aviso con «Deshacer»", async () => {
    patient.mockResolvedValue({ patient: facts });
    cancel.mockResolvedValue({ success: true });
    openPanel();
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancelar cita" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(toastSuccess).toHaveBeenCalledWith(
      "Cita de Paciente 1: Cancelada.",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Deshacer" }),
      }),
    );
  });

  it("al abrir, el foco va al título; al cerrar, vuelve a la cita", async () => {
    patient.mockResolvedValue({ patient: facts });
    const { opener } = openPanel();
    await waitFor(() => expect(document.activeElement?.tagName).toBe("H2"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
