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
      screen.getByText("87654321X · Tel. +34 699 333 444 / +34 911 000 000"),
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
    expect(screen.getByText("- · Tel. +34 600 000 000")).toBeInTheDocument();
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
    expect(screen.getByLabelText("Nombre*")).toHaveValue("Pepe");
    expect(screen.getByLabelText("Apellidos*")).toHaveValue("López Ruiz");
    expect(
      document.querySelector<HTMLInputElement>('input[name="mode"]')?.value,
    ).toBe("new");

    fireEvent.click(screen.getByRole("button", { name: "Volver a buscar" }));
    expect(screen.getByLabelText(/Buscar paciente/)).toHaveValue(
      "Pepe López Ruiz",
    );
  });

  it.each([
    ["+34 600 111 222", "Teléfono*"],
    ["12345678Z", "Documento (DNI/NIE/pasaporte)"],
  ])("lleva %s al campo %s", async (text, label) => {
    search.mockResolvedValue([]);
    render(<PatientPicker />);
    await typeAndWait(text);
    fireEvent.click(
      screen.getByRole("button", { name: "Crear paciente nuevo" }),
    );
    expect(screen.getByLabelText(label)).toHaveValue(text);
    expect(screen.getByLabelText("Nombre*")).toHaveValue("");
  });

  it("el paciente nuevo pide aseguradora y no exige la fecha de nacimiento", async () => {
    search.mockResolvedValue([]);
    listInsurance.mockResolvedValue([
      { id: "ins-1", label: "Adeslas", active: true },
      { id: "ins-2", label: "Sanitas", active: true },
      { id: "ins-3", label: "Caser antigua", active: false },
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
    // Los mismos obligatorios que «Nuevo paciente» (first-record-form.test).
    expect(requiredFields()).toEqual(["Nombre", "Apellidos", "Teléfono"]);
    const insurer = screen.getByLabelText("Aseguradora");
    expect(insurer).toHaveValue("");
    expect(screen.getByRole("option", { name: "Sanitas" })).toBeInTheDocument();
    // Una desactivada en Configuración no se ofrece a un paciente nuevo.
    expect(screen.queryByRole("option", { name: "Caser antigua" })).toBeNull();
    fireEvent.change(insurer, { target: { value: "ins-2" } });
    expect(insurer).toHaveAttribute("name", "patientInsuranceEntityId");
    expect(insurer).toHaveValue("ins-2");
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
    expect(screen.getByLabelText("Aseguradora")).toHaveValue("");
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("si la búsqueda falla no dice que el paciente no existe", async () => {
    search.mockRejectedValue(new Error("sin red"));
    render(<PatientPicker />);
    await typeAndWait("ana");
    expect(screen.getByText(/No se ha podido buscar/)).toBeInTheDocument();
    expect(screen.queryByText(/No hay ningún paciente/)).toBeNull();
  });
});

// Las etiquetas marcadas con * y sus campos, que deben ser obligatorios.
function requiredFields(): string[] {
  return Array.from(document.querySelectorAll("label"))
    .filter((label) => label.textContent?.endsWith("*"))
    .map((label) => {
      const field = document.getElementById(label.htmlFor);
      expect(field).toBeRequired();
      return label.textContent!.slice(0, -1);
    });
}
