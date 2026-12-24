import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  buildPatientClinicalSummary,
  type PatientClinicalSummary,
} from "@/lib/patient-clinical-summary";
import type { AntecedenteType, Patient, PatientAntecedente } from "@/lib/types";
import { PatientClinicalHeader } from "./patient-clinical-header";

// Fase 1 · alergias ocultas al pasar consulta: la cabecera enseña siempre
// nombre, edad, alergias (registradas, «Sin alergias conocidas» con fecha o
// «Sin preguntar»), medicación actual y antecedentes.

function summary(
  overrides: Partial<PatientClinicalSummary> = {},
): PatientClinicalSummary {
  return {
    name: "Ana Prueba",
    dateOfBirth: "1980-01-01",
    drugAllergies: null,
    drugAllergiesStatus: "sin_preguntar",
    drugAllergiesReviewedAt: null,
    currentMedications: null,
    personalAntecedentes: [],
    familyAntecedentes: [],
    ...overrides,
  };
}

function allergiesBox() {
  return screen.getByTestId("header-allergies");
}

describe("PatientClinicalHeader", () => {
  // Al leer una consulta ya cerrada no se contesta: solo al escribirla.
  it("solo ofrece contestar las alergias si se le pasa el paciente", () => {
    const { rerender } = render(<PatientClinicalHeader summary={summary()} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<PatientClinicalHeader summary={summary()} patientId="p1" />);
    expect(
      screen.getByRole("button", { name: "Anotar alergia" }),
    ).toBeInTheDocument();
  });

  it("enseña nombre y edad", () => {
    render(<PatientClinicalHeader summary={summary()} />);
    expect(screen.getByText("Ana Prueba")).toBeTruthy();
    expect(screen.getByText(/\d+ años/)).toBeTruthy();
  });

  it("alergias registradas: el texto, resaltado", () => {
    render(
      <PatientClinicalHeader
        summary={summary({
          drugAllergies: "Penicilina",
          drugAllergiesStatus: "registradas",
        })}
      />,
    );
    expect(within(allergiesBox()).getByText("Penicilina")).toBeTruthy();
    expect(allergiesBox().dataset.tone).toBe("alert");
  });

  it("«Sin alergias conocidas» lleva la fecha en que se comprobó", () => {
    render(
      <PatientClinicalHeader
        summary={summary({
          drugAllergiesStatus: "sin_alergias",
          drugAllergiesReviewedAt: "2026-12-17T10:00:00Z",
        })}
      />,
    );
    expect(
      within(allergiesBox()).getByText("Sin alergias conocidas"),
    ).toBeTruthy();
    expect(
      within(allergiesBox()).getByText("Comprobado el 17/12/2026"),
    ).toBeTruthy();
    expect(allergiesBox().dataset.tone).toBe("ok");
  });

  it("«Sin preguntar» no se confunde con «sin alergias»", () => {
    render(<PatientClinicalHeader summary={summary()} />);
    expect(within(allergiesBox()).getByText("Sin preguntar")).toBeTruthy();
    expect(allergiesBox().dataset.tone).toBe("unknown");
    expect(screen.queryByText("Sin alergias conocidas")).toBeNull();
  });

  it("enseña medicación y antecedentes personales y familiares", () => {
    render(
      <PatientClinicalHeader
        summary={summary({
          currentMedications: "Omeprazol 20 mg",
          personalAntecedentes: ["Diabetes (tipo 2)", "HTA"],
          familyAntecedentes: ["Sordera"],
        })}
      />,
    );
    expect(screen.getByText("Omeprazol 20 mg")).toBeTruthy();
    expect(
      screen.getByText("Diabetes (tipo 2), HTA. Familiares: Sordera"),
    ).toBeTruthy();
  });

  it("sin datos lo dice en vez de dejar el hueco", () => {
    render(<PatientClinicalHeader summary={summary({ dateOfBirth: null })} />);
    expect(screen.getByText("Edad sin indicar")).toBeTruthy();
    expect(screen.getByText("Sin medicación registrada")).toBeTruthy();
    expect(screen.getByText("Sin antecedentes registrados")).toBeTruthy();
  });

  it("un texto largo se recorta y «Ver todo» lo despliega (botón de teclado)", () => {
    const long = "Medicamento ".repeat(20).trim();
    render(
      <PatientClinicalHeader summary={summary({ currentMedications: long })} />,
    );
    const toggle = screen.getByRole("button", { name: "Ver todo" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText(long).className).toContain("line-clamp-2");
    fireEvent.click(toggle);
    expect(
      screen
        .getByRole("button", { name: "Ver menos" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByText(long).className).not.toContain("line-clamp-2");
  });

  it("las alergias no se recortan nunca", () => {
    const long = "Alergia ".repeat(30).trim();
    render(
      <PatientClinicalHeader
        summary={summary({
          drugAllergies: long,
          drugAllergiesStatus: "registradas",
          currentMedications: "x".repeat(200),
        })}
      />,
    );
    expect(within(allergiesBox()).getByText(long).className).not.toContain(
      "line-clamp",
    );
  });

  it("no avisa sola cruzando tratamiento y alergias", () => {
    render(
      <PatientClinicalHeader
        summary={summary({
          drugAllergies: "Penicilina",
          drugAllergiesStatus: "registradas",
        })}
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("buildPatientClinicalSummary", () => {
  it("toma los antecedentes marcados, en el orden del catálogo, con su detalle", () => {
    const types = [
      { id: "t2", name: "HTA", category: "personal", displayOrder: 2 },
      { id: "t1", name: "Diabetes", category: "personal", displayOrder: 1 },
      { id: "t3", name: "Asma", category: "personal", displayOrder: 3 },
      { id: "f1", name: "Sordera", category: "familiar", displayOrder: 1 },
    ] as AntecedenteType[];
    const marked = [
      { antecedenteTypeId: "t2", detalle: null },
      { antecedenteTypeId: "t1", detalle: " tipo 2 " },
      { antecedenteTypeId: "f1", detalle: "" },
    ] as PatientAntecedente[];
    const result = buildPatientClinicalSummary(
      {
        firstName: "Ana",
        lastName: "Prueba",
        dateOfBirth: null,
        drugAllergies: null,
        drugAllergiesStatus: "sin_preguntar",
        drugAllergiesReviewedAt: null,
        currentMedications: null,
      } as Patient,
      types,
      marked,
    );
    expect(result.personalAntecedentes).toEqual(["Diabetes (tipo 2)", "HTA"]);
    expect(result.familyAntecedentes).toEqual(["Sordera"]);
  });
});
