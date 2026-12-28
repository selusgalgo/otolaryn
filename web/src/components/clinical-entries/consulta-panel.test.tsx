import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { PatientClinicalSummary } from "@/lib/patient-clinical-summary";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClinicalEntry } from "@/lib/types";
import { ConsultaWorkspace, OpenConsultaLink } from "./consulta-panel";

// useSearchParams que sigue a window.location: history.pushState (parcheado
// abajo) avisa con "locationchange", como hace Next con su router.
vi.mock("next/navigation", async () => {
  const React = await import("react");
  return {
    usePathname: () => window.location.pathname,
    useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => {
      const search = React.useSyncExternalStore(
        (cb: () => void) => {
          window.addEventListener("locationchange", cb);
          window.addEventListener("popstate", cb);
          return () => {
            window.removeEventListener("locationchange", cb);
            window.removeEventListener("popstate", cb);
          };
        },
        () => window.location.search,
      );
      return new URLSearchParams(search);
    },
  };
});
const recordConsultaOpened = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@/lib/actions/clinical-entries", () => ({
  listClinicalEntryAddendaAction: vi.fn(() => Promise.resolve({ addenda: [] })),
  addClinicalEntryAddendumAction: vi.fn(),
  recordConsultaOpenedAction: recordConsultaOpened,
}));
vi.mock("@/components/clinical-entries/attachments-panel", () => ({
  AttachmentsPanel: () => null,
}));

function entry(
  id: string,
  overrides: Partial<ClinicalEntry> = {},
): ClinicalEntry {
  return {
    id,
    tenantId: "t1",
    patientId: "p1",
    authorUserId: "u1",
    visitDate: "2026-11-05T10:30:00.000Z",
    chiefComplaint: `<p>Motivo ${id}</p>`,
    examinationFindings: null,
    diagnosis: `Diagnóstico ${id}`,
    treatment: null,
    followUpNotes: null,
    evolution: null,
    report: null,
    referringDoctor: null,
    authorName: "Ana Pérez",
    authorHonorific: "Dra.",
    practitionerUserId: "u1",
    practitionerName: "Ana Pérez",
    practitionerHonorific: "Dra.",
    status: "firmada",
    draftUpdatedAt: null,
    signedAt: "2026-11-05T11:45:00.000Z",
    signedByUserId: "u1",
    appointmentId: null,
    createdAt: "2026-11-05T10:30:00.000Z",
    ...overrides,
  };
}

// Más reciente primero, como el listado; el borrador no entra en el panel.
const ENTRIES = [
  entry("e1"),
  entry("draft", {
    status: "borrador",
    draftUpdatedAt: "2026-11-21T00:00:00.000Z",
  }),
  entry("e2", {
    visitDate: "2026-10-01T09:00:00.000Z",
    authorName: null,
    authorHonorific: null,
    practitionerName: null,
    practitionerHonorific: null,
  }),
  // Anterior a la firma (fase 2): cerrada, pero sin firma.
  entry("e3", {
    visitDate: "2026-08-01T09:00:00.000Z",
    status: "historica",
    signedAt: null,
    signedByUserId: null,
  }),
];

function renderWorkspace({
  canViewContent = true,
  canAddAddenda = true,
  entries = ENTRIES,
  clinicalSummary = null as PatientClinicalSummary | null,
} = {}) {
  return render(
    <ConsultaWorkspace
      patientId="p1"
      entries={entries}
      template="orl"
      enabledFields={[
        "chiefComplaint",
        "examinationFindings",
        "diagnosis",
        "treatment",
        "followUpNotes",
      ]}
      canViewContent={canViewContent}
      canAddAddenda={canAddAddenda}
      clinicalSummary={clinicalSummary}
    >
      <table>
        <tbody>
          {ENTRIES.filter((e) => e.status !== "borrador").map((e) => (
            <tr key={e.id}>
              <td>
                <OpenConsultaLink patientId="p1" entryId={e.id}>
                  {`Abrir ${e.id}`}
                </OpenConsultaLink>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ConsultaWorkspace>,
  );
}

const panel = () => screen.getByRole("complementary", { name: "Consulta" });
const consultaParam = () =>
  new URLSearchParams(window.location.search).get("consulta");

beforeEach(() => {
  window.history.replaceState(null, "", "/patients/p1?entriesPage=1");
  const original = window.history.pushState.bind(window.history);
  vi.spyOn(window.history, "pushState").mockImplementation((...args) => {
    original(...args);
    window.dispatchEvent(new Event("locationchange"));
  });
});

afterEach(() => vi.restoreAllMocks());

describe("ConsultaWorkspace", () => {
  it("al cerrar con Escape, el foco vuelve a la fila de la consulta", () => {
    renderWorkspace();
    fireEvent.click(screen.getByRole("link", { name: "Abrir e2" }));
    expect(panel()).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("link", { name: "Abrir e2" })).toHaveFocus();
  });

  it("un clic en la consulta abre el panel con fecha, doctor y campos, y lo refleja en la URL", () => {
    renderWorkspace();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Abrir e1"));

    expect(consultaParam()).toBe("e1");
    // No pierde los demás parámetros de la ficha (página del listado).
    expect(new URLSearchParams(window.location.search).get("entriesPage")).toBe(
      "1",
    );
    expect(within(panel()).getByText("Dra. Ana Pérez")).toBeInTheDocument();
    expect(within(panel()).getByText("Motivo e1")).toBeInTheDocument();
    expect(within(panel()).getByText("Diagnóstico e1")).toBeInTheDocument();
    expect(screen.getByText("Abrir e1").closest("a")).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("flota sobre la ficha: la deja inerte y sin scroll, y un clic en el fondo oscuro lo cierra", () => {
    const { container } = renderWorkspace();
    fireEvent.click(screen.getByText("Abrir e1"));

    const ficha = screen.getByText("Abrir e1").closest("table")!.parentElement!;
    expect(ficha).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(container.querySelector("[aria-hidden].fixed")!);

    expect(consultaParam()).toBeNull();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(ficha).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
  });

  it("Ctrl/Cmd+clic sigue yendo a la página de la consulta (no abre el panel)", () => {
    renderWorkspace();
    const link = screen.getByText("Abrir e1").closest("a")!;
    expect(link).toHaveAttribute("href", "/patients/p1/clinical-entries/e1");

    // El panel no debe cancelar la navegación del navegador; se anota y se
    // cancela aquí (jsdom no navega de verdad).
    let navigationKept = false;
    const onClick = (event: MouseEvent) => {
      navigationKept = !event.defaultPrevented;
      event.preventDefault();
    };
    window.addEventListener("click", onClick);
    fireEvent.click(link, { metaKey: true });
    window.removeEventListener("click", onClick);

    expect(navigationKept).toBe(true);
    expect(consultaParam()).toBeNull();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("cada consulta que se abre en el panel se pide a la API, para que quede en el registro de accesos", () => {
    recordConsultaOpened.mockClear();
    renderWorkspace();
    expect(recordConsultaOpened).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Abrir e1"));
    expect(recordConsultaOpened).toHaveBeenCalledWith("e1");

    fireEvent.click(
      within(panel()).getByRole("button", { name: "Consulta anterior" }),
    );
    expect(recordConsultaOpened).toHaveBeenLastCalledWith("e2");
  });

  it("anterior/siguiente recorren las cerradas saltándose los borradores", () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=e1");
    renderWorkspace();

    expect(
      within(panel()).getByRole("button", { name: "Consulta más reciente" }),
    ).toBeDisabled();
    fireEvent.click(
      within(panel()).getByRole("button", { name: "Consulta anterior" }),
    );
    expect(consultaParam()).toBe("e2");
    expect(
      within(panel()).getByText("Profesional no indicado"),
    ).toBeInTheDocument();

    fireEvent.click(
      within(panel()).getByRole("button", { name: "Consulta anterior" }),
    );
    expect(consultaParam()).toBe("e3");
    expect(
      within(panel()).getByRole("button", { name: "Consulta anterior" }),
    ).toBeDisabled();

    fireEvent.click(
      within(panel()).getByRole("button", { name: "Consulta más reciente" }),
    );
    expect(consultaParam()).toBe("e2");
  });

  it("una consulta firmada no se edita ni se elimina: muestra quién la firmó y cuándo, y ofrece añadir una adenda", async () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=e1");
    renderWorkspace();

    expect(within(panel()).getByTestId("consulta-signature")).toHaveTextContent(
      "Firmada por Dra. Ana Pérez el 05/11/2026 a las 12:45",
    );
    expect(
      within(panel()).queryByRole("button", { name: "Editar" }),
    ).not.toBeInTheDocument();
    expect(
      within(panel()).queryByRole("button", { name: /Eliminar/ }),
    ).not.toBeInTheDocument();
    expect(
      await within(panel()).findByRole("button", { name: "Añadir adenda" }),
    ).toBeInTheDocument();
  });

  it("una consulta anterior a la firma lo dice, y nunca aparece como firmada", async () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=e3");
    renderWorkspace();
    expect(within(panel()).getByTestId("consulta-signature")).toHaveTextContent(
      "Anterior a la firma",
    );
    expect(within(panel()).queryByText(/Firmada por/)).not.toBeInTheDocument();
    expect(
      await within(panel()).findByRole("button", { name: "Añadir adenda" }),
    ).toBeInTheDocument();
  });

  it("deja a la vista alergias, medicación y antecedentes al leer", () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=e1");
    renderWorkspace({
      clinicalSummary: {
        name: "Ana Prueba",
        dateOfBirth: "1980-01-01",
        drugAllergies: "Penicilina",
        drugAllergiesStatus: "registradas",
        drugAllergiesReviewedAt: null,
        currentMedications: "Omeprazol",
        personalAntecedentes: ["HTA"],
        familyAntecedentes: [],
      },
    });
    const header = within(panel()).getByRole("region", {
      name: "Datos clínicos del paciente",
    });
    expect(within(header).getByText("Penicilina")).toBeInTheDocument();
    expect(within(header).getByText("Omeprazol")).toBeInTheDocument();
    expect(within(header).getByText("HTA")).toBeInTheDocument();
  });

  it("sin permiso (recepción) no se ofrecen adendas", () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=e1");
    renderWorkspace({ canViewContent: false, canAddAddenda: false });
    expect(
      within(panel()).queryByRole("button", { name: "Añadir adenda" }),
    ).not.toBeInTheDocument();
    expect(panel().querySelector("footer")).toBeNull();
  });

  it("recepción ve la fecha, el médico y lo imprimible, no el contenido", () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=e1");
    renderWorkspace({
      canViewContent: false,
      canAddAddenda: false,
      // Así la manda la API a recepción.
      entries: [
        entry("e1", {
          chiefComplaint: null,
          diagnosis: null,
          hasTreatment: true,
          hasReport: false,
        }),
      ],
    });
    expect(within(panel()).getByText("Dra. Ana Pérez")).toBeInTheDocument();
    expect(
      within(panel()).getByText(/solo lo ven los profesionales/),
    ).toBeInTheDocument();
    expect(within(panel()).queryByText("Motivo")).not.toBeInTheDocument();
    expect(
      within(panel()).getByRole("link", { name: "Imprimir tratamiento" }),
    ).toHaveAttribute("href", "/patients/p1/clinical-entries/e1/treatment-pdf");
    expect(
      within(panel()).queryByRole("link", { name: "Imprimir informe" }),
    ).not.toBeInTheDocument();
  });

  it("Escape cierra el panel", () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=e2");
    renderWorkspace();
    expect(panel()).toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });

    expect(consultaParam()).toBeNull();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("una consulta que no está en la página del listado ofrece abrirla en su página", () => {
    window.history.replaceState(null, "", "/patients/p1?consulta=otra");
    renderWorkspace();
    expect(
      within(panel()).getByText(/no está en la página actual/),
    ).toBeInTheDocument();
    expect(
      within(panel()).getByRole("link", { name: "Abrir la consulta" }),
    ).toHaveAttribute("href", "/patients/p1/clinical-entries/otra");
  });
});
