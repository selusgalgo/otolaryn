import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Me, Patient } from "@/lib/types";
import PatientDetailPage from "./page";

// La ficha entera, con cada bloque sustituido por una marca: aquí solo se
// mira qué bloques hay y en qué orden.
const { api, user, mark } = vi.hoisted(() => ({
  api: vi.fn(),
  user: { me: {} as Me },
  mark: (name: string) => () => <div data-block={name} />,
}));
vi.mock("@/lib/api", () => ({ apiFetch: api, ApiError: class {} }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => user.me }));
vi.mock("@/lib/session", () => ({ getSessionToken: async () => "token" }));
vi.mock("@/lib/jwt", () => ({ decodeJwtClaims: () => ({ sub: "yo" }) }));
vi.mock("@/lib/insurance", () => ({ getInsuranceOptions: async () => [] }));
vi.mock("@/lib/practitioners", () => ({
  getPractitionerOptions: async () => [],
}));
vi.mock("@/lib/clinic-consultation-template", () => ({
  getClinicConsultationConfig: async () => ({
    template: undefined,
    fields: [],
  }),
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));

vi.mock("@/components/clinical-entries/consulta-panel", () => ({
  ConsultaWorkspace: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/patients/patient-identity-card", () => ({
  PatientIdentityCard: mark("identidad"),
}));
vi.mock("@/components/patients/patient-pending-card", () => ({
  PatientPendingCard: (props: { missing: string | null }) => (
    <div data-block="pendiente" data-missing={props.missing ?? ""} />
  ),
}));
vi.mock("@/components/patients/patient-allergies-strip", () => ({
  PatientAllergiesStrip: mark("alergias"),
}));
vi.mock("@/components/patients/patient-history-card", () => ({
  PatientHistoryCard: (props: { filter: string }) => (
    <div data-block="historia" data-filter={props.filter} />
  ),
}));
vi.mock("@/components/patients/patient-notes-row", () => ({
  PatientNotesRow: mark("resumen"),
}));
vi.mock("@/components/patients/patient-medication-row", () => ({
  PatientMedicationRow: mark("medicacion"),
}));
vi.mock("@/components/patients/patient-antecedentes-row", () => ({
  PatientAntecedentesRow: mark("antecedentes"),
}));
vi.mock("@/components/patients/patient-data-card", () => ({
  PatientDataCard: mark("datos"),
}));
vi.mock("@/components/patients/patient-consents-card", () => ({
  PatientConsentsCard: mark("consentimientos"),
}));
vi.mock("@/components/patients/print-patient-record-dialog", () => ({
  PrintPatientRecordDialog: () => null,
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: () => null,
}));
vi.mock("@/components/appointments/start-consultation-button", () => ({
  StartConsultationButton: () => null,
}));

const patient = {
  id: "p1",
  firstName: "Lucía",
  lastName: "Martín",
  drugAllergies: null,
  drugAllergiesStatus: "sin_preguntar",
  drugAllergiesReviewedAt: null,
  currentMedications: null,
  notes: null,
  insuranceEntityId: null,
} as unknown as Patient;
const empty = { data: [], total: 0, page: 1, pageSize: 50 };

beforeEach(() => {
  user.me = { role: "admin", agendaAccess: true } as Me;
  api.mockReset();
  api.mockImplementation(async (path: string) => {
    if (path === "/patients/p1") return patient;
    if (path.includes("/clinical-entries")) return empty;
    if (path.startsWith("/appointments")) return empty;
    if (path === "/antecedente-types") return [];
    if (path.endsWith("/antecedentes")) return [];
    if (path.endsWith("/consents")) {
      return { consents: [], templates: [], privacyNotice: "pending" };
    }
    if (path === "/whatsapp-booking/feature-status") return { enabled: false };
    throw new Error(`sin simular: ${path}`);
  });
});

async function renderPage(query: Record<string, string> = {}) {
  render(
    await PatientDetailPage({
      params: Promise.resolve({ id: "p1" }),
      searchParams: Promise.resolve(query),
    }),
  );
  return [...document.querySelectorAll("[data-block], h2")].map(
    (el) => el.getAttribute("data-block") ?? el.textContent,
  );
}

describe("La ficha del paciente", () => {
  // Revisión de UX (bloque B1): «Datos clínicos» quedaba al final, bajo la
  // lista de citas de la Historia.
  it("los datos clínicos van antes que la Historia, tras las alergias", async () => {
    const blocks = await renderPage();
    const at = (name: string) => blocks.indexOf(name);
    expect(at("alergias")).toBeGreaterThan(-1);
    expect(at("alergias")).toBeLessThan(at("Datos clínicos"));
    expect(at("Datos clínicos")).toBeLessThan(at("resumen"));
    expect(at("antecedentes")).toBeLessThan(at("historia"));
  });

  // Revisión de UX (bloque B2): dos avisos a todo lo ancho por encima del
  // nombre del paciente.
  it("nada por encima del nombre: lo pendiente va justo debajo, en su tarjeta", async () => {
    const blocks = await renderPage();
    expect(blocks[0]).toBe("identidad");
    expect(blocks[1]).toBe("pendiente");
    expect(document.querySelector("[data-slot=notice]")).toBeNull();
    expect(screen.queryByText("Ficha sin completar")).not.toBeInTheDocument();
    // Una ficha recién creada: se le dice a la tarjeta qué falta.
    expect(document.querySelector("[data-block=pendiente]")).toHaveAttribute(
      "data-missing",
      "alergias, medicación, antecedentes y resumen clínico",
    );
  });

  it("con algo ya rellenado, la ficha deja de estar «sin completar»", async () => {
    api.mockImplementation(async (path: string) => {
      if (path === "/patients/p1") {
        return { ...patient, currentMedications: "Omeprazol" };
      }
      if (path.endsWith("/consents")) {
        return { consents: [], templates: [], privacyNotice: "signed" };
      }
      if (path === "/whatsapp-booking/feature-status")
        return { enabled: false };
      if (path === "/antecedente-types" || path.endsWith("/antecedentes")) {
        return [];
      }
      return empty;
    });
    await renderPage();
    expect(document.querySelector("[data-block=pendiente]")).toHaveAttribute(
      "data-missing",
      "",
    );
    expect(
      screen.getByRole("link", { name: "Completar lo que falta" }),
    ).toBeInTheDocument();
  });

  it("el filtro de la Historia sale de la dirección", async () => {
    await renderPage({ historia: "consultas" });
    expect(document.querySelector("[data-block=historia]")).toHaveAttribute(
      "data-filter",
      "consultas",
    );
  });

  it("recepción no ve antecedentes, y el orden es el mismo", async () => {
    user.me = { role: "recepcion", agendaAccess: true } as Me;
    const blocks = await renderPage();
    expect(blocks).not.toContain("antecedentes");
    expect(blocks.indexOf("medicacion")).toBeLessThan(
      blocks.indexOf("historia"),
    );
    expect(api).not.toHaveBeenCalledWith("/patients/p1/antecedentes");
  });
});
