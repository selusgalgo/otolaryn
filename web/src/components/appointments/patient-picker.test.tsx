import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Patient } from "@/lib/types";
import { PatientPicker } from "./patient-picker";

const search = vi.fn();
const listInsurance = vi.fn();
vi.mock("@/lib/actions/patients", () => ({
  searchPatientsAction: (q: string) => search(q),
  listInsuranceOptionsAction: () => listInsurance(),
}));

const patient = (over: Partial<Patient>): Patient =>
  ({
    id: "p",
    firstName: "Ana",
    lastName: "García",
    documentId: "12345678Z",
    phone: "+34 600 111 222",
    phone2: null,
    ...over,
  }) as Patient;

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset();
  listInsurance.mockReset();
  listInsurance.mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

async function typeAndWait(value: string) {
  fireEvent.change(screen.getByLabelText(/Buscar paciente/), {
    target: { value },
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
}

describe("PatientPicker", () => {
  it("anuncia que se busca por nombre, documento o teléfono", () => {
    render(<PatientPicker />);
    expect(
      screen.getByLabelText("Buscar paciente (nombre, documento o teléfono)"),
    ).toBeInTheDocument();
  });

  it("cada resultado muestra el teléfono junto al documento, para distinguir nombres parecidos", async () => {
    search.mockResolvedValue([
      patient({ id: "1", phone: "+34 600 111 222" }),
      patient({
        id: "2",
        documentId: "87654321X",
        phone: "+34 699 333 444",
        phone2: "911 000 000",
      }),
    ]);
    render(<PatientPicker />);
    await typeAndWait("ana garcia");

    expect(search).toHaveBeenCalledWith("ana garcia");
    expect(
      screen.getByText("12345678Z · Tel. +34 600 111 222"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("87654321X · Tel. +34 699 333 444 / 911 000 000"),
    ).toBeInTheDocument();
  });

  it("al elegir un paciente, el resumen conserva documento y teléfono", async () => {
    search.mockResolvedValue([patient({ id: "1" })]);
    render(<PatientPicker />);
    await typeAndWait("ana");

    fireEvent.click(screen.getByRole("button", { name: /Ana García/ }));
    expect(
      screen.getByText("12345678Z · Tel. +34 600 111 222"),
    ).toBeInTheDocument();
    expect(
      document.querySelector<HTMLInputElement>('input[name="patientId"]')
        ?.value,
    ).toBe("1");
  });

  it("un paciente sin documento se muestra con el guion habitual y su teléfono", async () => {
    search.mockResolvedValue([
      patient({ id: "1", documentId: null, phone: "600000000" }),
    ]);
    render(<PatientPicker />);
    await typeAndWait("ana");
    expect(screen.getByText("- · Tel. 600000000")).toBeInTheDocument();
  });

  it("si no existe, lleva lo escrito a la ficha nueva y permite volver", async () => {
    search.mockResolvedValue([]);
    render(<PatientPicker />);
    expect(
      screen.queryByRole("button", { name: "Crear paciente nuevo" }),
    ).not.toBeInTheDocument();
    await typeAndWait("Pepe López Ruiz");
    expect(
      screen.getByText("No hay ningún paciente con esos datos."),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Crear paciente nuevo" }),
    );
    expect(screen.getByLabelText("Nombre")).toHaveValue("Pepe");
    expect(screen.getByLabelText("Apellidos")).toHaveValue("López Ruiz");
    expect(
      document.querySelector<HTMLInputElement>('input[name="mode"]')?.value,
    ).toBe("new");

    fireEvent.click(screen.getByRole("button", { name: "Volver a buscar" }));
    expect(screen.getByLabelText(/Buscar paciente/)).toHaveValue(
      "Pepe López Ruiz",
    );
  });

  it.each([
    ["+34 600 111 222", "Teléfono"],
    ["12345678Z", "Documento (DNI/NIE/pasaporte)"],
  ])("lleva %s al campo %s", async (text, label) => {
    search.mockResolvedValue([]);
    render(<PatientPicker />);
    await typeAndWait(text);
    fireEvent.click(
      screen.getByRole("button", { name: "Crear paciente nuevo" }),
    );
    expect(screen.getByLabelText(label)).toHaveValue(text);
    expect(screen.getByLabelText("Nombre")).toHaveValue("");
  });

  it("el paciente nuevo pide aseguradora y no exige la fecha de nacimiento", async () => {
    search.mockResolvedValue([]);
    listInsurance.mockResolvedValue([
      { id: "ins-1", label: "Adeslas" },
      { id: "ins-2", label: "Sanitas" },
    ]);
    render(<PatientPicker />);
    await typeAndWait("Pepe López");
    fireEvent.click(
      screen.getByRole("button", { name: "Crear paciente nuevo" }),
    );
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
    });

    expect(screen.getByLabelText("Fecha de nacimiento")).not.toBeRequired();
    const insurer = screen.getByRole("combobox", { name: "Aseguradora" });
    const sent = () =>
      document.querySelector<HTMLInputElement>(
        'input[name="patientInsuranceEntityId"]',
      )?.value;
    expect(sent()).toBe("");

    // Se busca escribiendo, sin tildes ni mayúsculas.
    fireEvent.focus(insurer);
    fireEvent.change(insurer, { target: { value: "SANI" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Sanitas",
    ]);
    fireEvent.keyDown(insurer, { key: "Enter" });
    expect(sent()).toBe("ins-2");
    expect(insurer).toHaveValue("Sanitas");
    expect(listInsurance).toHaveBeenCalledTimes(1);
  });

  it("si no se pueden cargar las aseguradoras, deja dar la cita sin ella", async () => {
    search.mockResolvedValue([]);
    listInsurance.mockRejectedValue(new Error("sin red"));
    render(<PatientPicker />);
    await typeAndWait("Pepe");
    fireEvent.click(
      screen.getByRole("button", { name: "Crear paciente nuevo" }),
    );
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
    });
    const insurer = screen.getByRole("combobox", { name: "Aseguradora" });
    fireEvent.focus(insurer);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Sin especificar",
    ]);
  });

  it("si la búsqueda falla no dice que el paciente no existe", async () => {
    search.mockRejectedValue(new Error("sin red"));
    render(<PatientPicker />);
    await typeAndWait("ana");
    expect(screen.getByText(/No se ha podido buscar/)).toBeInTheDocument();
    expect(screen.queryByText(/No hay ningún paciente/)).toBeNull();
  });
});
