import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DraftScopeProvider } from "@/components/layout/draft-scope";
import type { ClinicalEntry } from "@/lib/types";
import {
  ClinicalEntryForm,
  type ResponsibleField,
} from "./clinical-entry-form";

vi.mock("next/navigation", () => ({
  usePathname: () => "/patients/p1/clinical-entries/new",
  useRouter: () => ({ push: vi.fn() }),
}));
// El editor de verdad se prueba aparte (rich-text-editor.test): aquí basta
// ver qué recibe.
vi.mock("@/components/ui/rich-text-editor", () => ({
  RichTextEditor: ({
    value,
    onChange,
    labelledBy,
    autoFocus,
  }: {
    value: string;
    onChange: (v: string) => void;
    labelledBy?: string;
    autoFocus?: boolean;
  }) => (
    <textarea
      aria-labelledby={labelledBy}
      data-autofocus={autoFocus ? "true" : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

const RESPONSIBLE: ResponsibleField = {
  options: [
    { id: "doc-cita", label: "Dra. Ana Pérez" },
    { id: "doc-otro", label: "Dr. Luis Gil" },
  ],
  defaultId: "doc-cita",
  source: "cita",
};

function renderForm(responsible: ResponsibleField = RESPONSIBLE) {
  return render(
    <DraftScopeProvider scope="t1:u1">
      <ClinicalEntryForm
        action={vi.fn().mockResolvedValue({})}
        draftKey="new:p1"
        initialValues={
          { visitDate: "2026-11-02T10:30:00.000Z" } as ClinicalEntry
        }
        responsible={responsible}
        serverDraft={{ save: vi.fn().mockResolvedValue({ id: "d1" }) }}
      />
    </DraftScopeProvider>,
  );
}

// Al abrir la consulta el foco se quedaba en la barra lateral, y antes de lo
// clínico había fecha, profesional y sus explicaciones: con el zoom al 125 %
// «Motivo» quedaba al borde de la pantalla.
describe("ClinicalEntryForm — empezar a escribir sin buscar", () => {
  it("el cursor empieza en el primer campo de la consulta", () => {
    renderForm();
    const editors = screen.getAllByRole("textbox");
    const first = screen.getByRole("textbox", { name: "Motivo de consulta" });
    expect(first).toHaveAttribute("data-autofocus", "true");
    expect(
      editors.filter((e) => e.getAttribute("data-autofocus") === "true"),
    ).toHaveLength(1);
  });

  it("cada texto se anuncia con el nombre de su campo", () => {
    renderForm();
    for (const name of ["Motivo de consulta", "Exploración"]) {
      expect(screen.getByRole("textbox", { name })).toBeInTheDocument();
    }
  });

  it("fecha y responsable van en una línea, con «Cambiar fecha o profesional»", () => {
    renderForm();
    expect(
      screen.getByText(
        "Consulta del 02/11/2026 a las 11:30 · Responsable: Dra. Ana Pérez",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: "Profesional responsable" }),
    ).toBeNull();

    const toggle = screen.getByRole("button", {
      name: "Cambiar fecha o profesional",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("combobox", { name: "Profesional responsable" }),
    ).toHaveValue("doc-cita");
    expect(screen.getByLabelText("Fecha de la consulta")).toBeVisible();
  });

  it("si falta el responsable, los campos salen ya abiertos para elegirlo", () => {
    renderForm({ ...RESPONSIBLE, defaultId: null, source: null });
    expect(
      screen.getByRole("combobox", { name: "Profesional responsable" }),
    ).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Cambiar fecha o profesional" }),
    ).toBeNull();
  });

  it("aunque estén ocultos, fecha y responsable se envían con el formulario", () => {
    const { container } = renderForm();
    const form = container.querySelector("form")!;
    const data = new FormData(form);
    expect(data.get("practitionerId")).toBe("doc-cita");
    expect(data.get("visitDate")).toBe("2026-11-02T11:30");
    expect(
      within(form).getByLabelText("Fecha de la consulta"),
    ).not.toBeVisible();
  });
});
