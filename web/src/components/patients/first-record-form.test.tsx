import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Radix mide la casilla dentro de un <form>; jsdom no trae ResizeObserver
// (igual que en passes-consultation-field.test.tsx).
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const { complete, push } = vi.hoisted(() => ({
  complete: vi.fn<(...args: unknown[]) => Promise<{ success: boolean }>>(() =>
    Promise.resolve({ success: true }),
  ),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/lib/actions/patients", () => ({
  completeFirstRecordAction: complete,
}));
// El editor enriquecido real necesita un navegador; aquí basta un textarea.
vi.mock("@/components/ui/rich-text-editor", () => ({
  RichTextEditor: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string) => void;
  }) => (
    <textarea
      aria-label="Resumen clínico"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));
vi.mock("@/components/patients/possible-duplicate-warning", () => ({
  PossibleDuplicateWarning: () => null,
}));

import { FirstRecordForm } from "./first-record-form";
import { PatientForm } from "./patient-form";
import type { AntecedenteType, Patient } from "@/lib/types";

const patient = {
  id: "p1",
  firstName: "Carmen",
  lastName: "Domínguez",
  dateOfBirth: "1980-05-01",
  phone: "600000000",
  drugAllergies: null,
  drugAllergiesStatus: "sin_preguntar",
  currentMedications: null,
  notes: null,
} as unknown as Patient;

function type(
  id: string,
  name: string,
  category: "personal" | "familiar",
  active = true,
): AntecedenteType {
  return { id, tenantId: "x", name, category, active, displayOrder: 1 };
}

const types = [
  type("t1", "Tabaco", "personal"),
  type("t2", "Diabetes", "familiar"),
  type("t3", "Retirado", "personal", false),
];

function renderForm() {
  return render(
    <FirstRecordForm patient={patient} types={types} initialMarked={[]} />,
  );
}

// Fase 3 · «Completar primera ficha»: datos, alergias, medicación,
// antecedentes y resumen clínico con un único guardado.
describe("FirstRecordForm", () => {
  beforeEach(() => {
    complete.mockClear();
    push.mockClear();
  });

  it("reúne todo en un formulario con un único Guardar", () => {
    renderForm();
    expect(screen.getByLabelText("Nombre*")).toBeTruthy();
    expect(screen.getByLabelText("Alergias medicamentosas")).toBeTruthy();
    expect(screen.getByLabelText("Medicación actual")).toBeTruthy();
    expect(screen.getByText("Antecedentes personales")).toBeTruthy();
    expect(screen.getByText("Antecedentes familiares")).toBeTruthy();
    expect(screen.getByLabelText("Resumen clínico")).toBeTruthy();
    expect(
      screen
        .getAllByRole("button", { name: /Guardar/ })
        .map((b) => b.textContent),
    ).toEqual(["Guardar primera ficha"]);
    // Un tipo desactivado que el paciente no tenía no se ofrece.
    expect(screen.queryByLabelText("Retirado")).toBeNull();
  });

  it("empieza por lo clínico, con los datos del paciente plegados debajo", () => {
    const { container } = renderForm();
    const details = container.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details).toContainElement(screen.getByLabelText("Nombre*"));
    const before = (a: Element, b: Element) =>
      expect(
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    before(screen.getByLabelText("Alergias medicamentosas"), details);
    before(screen.getByText("Antecedentes personales"), details);
    before(screen.getByLabelText("Resumen clínico"), details);
  });

  it("si un dato plegado no es válido, se despliega para verlo", () => {
    const { container } = renderForm();
    const details = container.querySelector("details")!;
    const name = screen.getByLabelText<HTMLInputElement>("Nombre*");
    fireEvent.change(name, { target: { value: "" } });
    expect(name.checkValidity()).toBe(false);
    expect(details.open).toBe(true);
  });

  it("si el servidor rechaza un dato plegado, lo despliega y lo enfoca", async () => {
    complete.mockResolvedValueOnce({
      success: false,
      fieldErrors: { phone: "El teléfono está incompleto" },
    } as never);
    const { container } = renderForm();
    fireEvent.submit(container.querySelector("form")!);
    expect(await screen.findByText("El teléfono está incompleto")).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByLabelText("Teléfono*")).toHaveFocus(),
    );
    expect(container.querySelector("details")!.open).toBe(true);
  });

  // Con un campo de una línea, guardar juntaba las líneas de lo ya escrito.
  it("conserva los saltos de línea de la medicación", async () => {
    const { container } = render(
      <FirstRecordForm
        patient={{ ...patient, currentMedications: "Enalapril\nOmeprazol" }}
        types={types}
        initialMarked={[]}
      />,
    );
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(complete).toHaveBeenCalled());
    const formData = complete.mock.calls[0].at(-1) as FormData;
    expect(String(formData.get("currentMedications")).split(/\r?\n/)).toEqual([
      "Enalapril",
      "Omeprazol",
    ]);
  });

  it("«Sin alergias conocidas» se desactiva si se escriben alergias", () => {
    renderForm();
    const sinAlergias = screen.getByRole("checkbox", {
      name: "Sin alergias conocidas",
    });
    expect((sinAlergias as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Alergias medicamentosas"), {
      target: { value: "Penicilina" },
    });
    expect((sinAlergias as HTMLButtonElement).disabled).toBe(true);
  });

  it("envía los antecedentes marcados de las dos categorías y vuelve a la ficha", async () => {
    const { container } = renderForm();
    fireEvent.click(screen.getByLabelText("Tabaco"));
    fireEvent.change(screen.getByLabelText("Detalle de Tabaco"), {
      target: { value: "10/día" },
    });
    fireEvent.click(screen.getByLabelText("Diabetes"));
    fireEvent.submit(container.querySelector("form")!);

    await waitFor(() => expect(complete).toHaveBeenCalled());
    const formData = complete.mock.calls[0].at(-1) as FormData;
    expect(complete.mock.calls[0][0]).toBe("p1");
    expect(JSON.parse(String(formData.get("antecedentes")))).toEqual([
      { antecedenteTypeId: "t1", detalle: "10/día" },
      { antecedenteTypeId: "t2" },
    ]);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/patients/p1"));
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

// Fase 4 · punto 9: los mismos obligatorios que en el alta desde la cita
// (patient-picker.test.tsx).
describe("Nuevo paciente", () => {
  it("marca como obligatorios nombre, apellidos y teléfono, y nada más", () => {
    render(
      <PatientForm
        action={vi.fn(() => Promise.resolve({}))}
        submitLabel="Crear paciente"
      />,
    );
    expect(requiredFields()).toEqual(["Nombre", "Apellidos", "Teléfono"]);
    expect(screen.getByLabelText("Fecha de nacimiento")).not.toBeRequired();
    expect(
      screen.getByText("Los campos con * son obligatorios."),
    ).toBeInTheDocument();
  });
});
