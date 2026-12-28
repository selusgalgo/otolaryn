import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Patient } from "@/lib/types";
import { PatientSearchCard } from "./patient-search";

const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/actions/patients", () => ({ searchPatientsAction: search }));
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
});
