import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Patient } from "@/lib/types";
import { PatientSearchCard } from "./patient-search";

const { search, nextOf, toEdit } = vi.hoisted(() => ({
  search: vi.fn(),
  nextOf: vi.fn(),
  toEdit: vi.fn(),
}));
vi.mock("@/lib/actions/patients", () => ({ searchPatientsAction: search }));
vi.mock("@/lib/actions/appointments", () => ({
  getNextAppointmentsAction: nextOf,
  getAppointmentToEditAction: toEdit,
}));
vi.mock("@/components/appointments/edit-appointment-dialog", () => ({
  EditAppointmentModal: (props: {
    startWithSlots?: boolean;
    patientName?: string;
    onOpenChange: (open: boolean) => void;
  }) => (
    <div
      data-testid="cambiar"
      data-slots={String(props.startWithSlots)}
      data-patient={props.patientName}
    >
      <button type="button" onClick={() => props.onOpenChange(false)}>
        cerrar
      </button>
    </div>
  ),
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: ({
    patient,
    triggerAriaLabel,
    onCreated,
  }: {
    patient: { id: string };
    triggerAriaLabel: string;
    onCreated: () => void;
  }) => (
    <button
      type="button"
      aria-label={triggerAriaLabel}
      data-patient={patient.id}
      onClick={onCreated}
    />
  ),
}));
vi.mock("@/components/patients/create-patient-dialog", () => ({
  CreatePatientDialog: ({ prefill }: { prefill: object }) => (
    <div data-testid="alta">{JSON.stringify(prefill)}</div>
  ),
}));

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset();
  nextOf.mockReset();
  nextOf.mockResolvedValue({});
  toEdit.mockReset();
});
afterEach(() => vi.useRealTimers());

const input = () => screen.getByRole("searchbox", { name: "Buscar paciente" });
async function type(value: string) {
  fireEvent.change(input(), { target: { value } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
}
const ana = {
  id: "1",
  firstName: "Ana",
  lastName: "García",
  documentId: "12345678Z",
  phone: "+34 600 111 222",
  phone2: null,
} as Patient;

describe("Buscar paciente en Inicio", () => {
  it("cada resultado lleva a su ficha o a darle cita", async () => {
    search.mockResolvedValue([{ ...ana, insuranceName: "Aseguradora Uno" }]);
    render(<PatientSearchCard practitioners={[]} canBook />);
    await type("ana gar");
    expect(search).toHaveBeenCalledWith("ana gar");
    expect(screen.getByRole("status")).toHaveTextContent(
      "1 paciente encontrado",
    );
    expect(
      screen.getByText("12345678Z · Tel. +34 600 111 222"),
    ).toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Aseguradora: Aseguradora Uno",
    );
    expect(
      screen.getByRole("link", { name: "Ver la ficha de Ana García" }),
    ).toHaveAttribute("href", "/patients/1");
    const book = screen.getByRole("button", { name: "Dar cita a Ana García" });
    expect(book).toHaveAttribute("data-patient", "1");
    // Con la cita dada, el buscador queda listo para el siguiente.
    fireEvent.click(book);
    expect(input()).toHaveValue("");
    expect(input()).toHaveFocus();
  });

  it("si no está, se crea con lo que se había escrito", async () => {
    search.mockResolvedValue([]);
    render(<PatientSearchCard practitioners={[]} canBook />);
    expect(screen.queryByTestId("alta")).not.toBeInTheDocument();
    await type("Elena Soto");
    expect(screen.getByRole("status")).toHaveTextContent(
      "No hay ningún paciente con esos datos.",
    );
    expect(screen.getByTestId("alta")).toHaveTextContent(
      '{"firstName":"Elena","lastName":"Soto"}',
    );
  });

  it("si falla la búsqueda no propone crearlo otra vez", async () => {
    search.mockRejectedValue(new Error("sin red"));
    render(<PatientSearchCard practitioners={[]} canBook />);
    await type("ana");
    expect(screen.getByRole("status")).toHaveTextContent(
      "No se ha podido buscar. Inténtalo de nuevo.",
    );
    expect(screen.queryByTestId("alta")).not.toBeInTheDocument();
  });

  it("sin acceso a la Agenda no ofrece dar cita", async () => {
    search.mockResolvedValue([ana]);
    render(<PatientSearchCard practitioners={null} canBook={false} />);
    await type("ana");
    expect(
      screen.queryByRole("button", { name: /Dar cita/ }),
    ).not.toBeInTheDocument();
  });

  // Revisión de UX (bloque C4): no se veía la próxima cita del paciente, y
  // cambiarla eran siete pasos.
  describe("la próxima cita en el resultado", () => {
    const next = {
      "1": {
        id: "a1",
        // Domingo 20 de enero de 2030, 10:00 en la clínica.
        scheduledAt: "2030-01-20T09:00:00.000Z",
        practitionerName: "Elena Ruiz",
        practitionerHonorific: "Dra.",
      },
    };

    it("se enseña con su día, su hora y con quién, y «Cambiar hora» la abre en los huecos", async () => {
      search.mockResolvedValue([ana]);
      nextOf.mockResolvedValue(next);
      toEdit.mockResolvedValue({ data: { appointment: { id: "a1" } } });
      render(<PatientSearchCard practitioners={[]} canBook />);
      await type("ana");
      expect(nextOf).toHaveBeenCalledWith(["1"]);
      expect(screen.getByText(/dom, 20 ene, 10:00/)).toBeInTheDocument();
      expect(screen.getByText(/Dra\. Elena Ruiz/)).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", {
            name: "Cambiar hora de la cita de Ana García",
          }),
        );
      });
      expect(toEdit).toHaveBeenCalledWith("a1");
      const dialog = screen.getByTestId("cambiar");
      expect(dialog).toHaveAttribute("data-slots", "true");
      expect(dialog).toHaveAttribute("data-patient", "Ana García");

      // Al cerrar se vuelve a mirar: la hora puede haber cambiado.
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "cerrar" }));
      });
      expect(nextOf).toHaveBeenCalledTimes(2);
    });

    it("quien no tiene cita por llegar no lleva la línea", async () => {
      search.mockResolvedValue([ana]);
      render(<PatientSearchCard practitioners={[]} canBook />);
      await type("ana");
      expect(screen.queryByText(/Próxima cita/)).not.toBeInTheDocument();
    });

    it("si no se puede abrir la cita, lo dice junto al botón", async () => {
      search.mockResolvedValue([ana]);
      nextOf.mockResolvedValue(next);
      toEdit.mockResolvedValue({ error: "No se ha podido abrir la cita." });
      render(<PatientSearchCard practitioners={[]} canBook />);
      await type("ana");
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /^Cambiar hora/ }));
      });
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No se ha podido abrir la cita.",
      );
    });

    it("sin acceso a la Agenda ni se pide", async () => {
      search.mockResolvedValue([ana]);
      render(<PatientSearchCard practitioners={null} canBook={false} />);
      await type("ana");
      expect(nextOf).not.toHaveBeenCalled();
    });

    it("si la consulta de las citas falla, el buscador sigue igual", async () => {
      search.mockResolvedValue([ana]);
      nextOf.mockRejectedValue(new Error("sin red"));
      render(<PatientSearchCard practitioners={[]} canBook />);
      await type("ana");
      expect(
        screen.getByRole("link", { name: "Ver la ficha de Ana García" }),
      ).toBeInTheDocument();
    });
  });
});
