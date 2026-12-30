import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DraftScopeProvider } from "@/components/layout/draft-scope";
import type {
  ClinicalEntryFormState,
  DraftSaveResult,
} from "@/lib/actions/clinical-entries";
import type { ClinicalEntry } from "@/lib/types";
import {
  ClinicalEntryForm,
  type ResponsibleField,
} from "./clinical-entry-form";

const push = vi.fn();
const recordAllergies = vi.fn();
vi.mock("@/lib/actions/patients", () => ({
  recordDrugAllergiesAction: (...args: unknown[]) => recordAllergies(...args),
  setDrugAllergiesStatusAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/patients/p1/clinical-entries/d1",
  useRouter: () => ({ push }),
}));
vi.mock("@/components/ui/rich-text-editor", () => ({
  RichTextEditor: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string) => void;
  }) => (
    <textarea
      aria-label="editor"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

const RESPONSIBLE: ResponsibleField = {
  options: [
    { id: "u1", label: "Dra. Ana Pérez" },
    { id: "u2", label: "Dr. Luis Gómez" },
  ],
  defaultId: "u1",
  source: "usuario",
};

type Action = (
  prev: ClinicalEntryFormState,
  fd: FormData,
) => Promise<ClinicalEntryFormState>;

function renderForm(opts: {
  currentUserId: string | null;
  responsible?: ResponsibleField;
  initialValues?: Partial<ClinicalEntry>;
  action?: Action;
  patientAllergies?: Parameters<
    typeof ClinicalEntryForm
  >[0]["patientAllergies"];
  patientId?: string;
}) {
  const action =
    opts.action ??
    vi.fn<Action>().mockResolvedValue({
      success: true,
      redirectTo: "/patients/p1/clinical-entries/d1?firmada=1",
    });
  render(
    <DraftScopeProvider scope="t1:u1">
      <ClinicalEntryForm
        action={action}
        draftKey="draft:d1"
        initialValues={
          opts.initialValues
            ? ({
                visitDate: "2026-12-17T09:30:00.000Z",
                ...opts.initialValues,
              } as ClinicalEntry)
            : undefined
        }
        responsible={opts.responsible ?? RESPONSIBLE}
        signing={{ currentUserId: opts.currentUserId }}
        patientAllergies={opts.patientAllergies}
        attachmentsPatientId={opts.patientId}
        serverDraft={{
          draftId: "d1",
          save: vi
            .fn<() => Promise<DraftSaveResult>>()
            .mockResolvedValue({ id: "d1" }),
        }}
      />
    </DraftScopeProvider>,
  );
  return action;
}

const signButton = () =>
  screen.getByRole("button", { name: "Finalizar y firmar" });

beforeEach(() => {
  push.mockClear();
  recordAllergies.mockReset().mockResolvedValue({ success: true });
  localStorage.clear();
});

describe("ClinicalEntryForm — Finalizar y firmar", () => {
  it("el responsable ve «Finalizar y firmar» y antes de firmar un resumen", async () => {
    const action = renderForm({ currentUserId: "u1" });
    fireEvent.change(screen.getByLabelText("Diagnóstico"), {
      target: { value: "Otitis externa" },
    });
    fireEvent.click(signButton());

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("¿Finalizar y firmar la consulta?");
    expect(dialog).toHaveTextContent("Dra. Ana Pérez");
    expect(dialog).toHaveTextContent("Otitis externa");
    expect(dialog).toHaveTextContent(/no se puede editar ni eliminar/);
    // Nada se firma hasta confirmar.
    expect(action).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Firmar" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const formData = (action as ReturnType<typeof vi.fn>).mock
      .calls[0][1] as FormData;
    expect(formData.get("diagnosis")).toBe("Otitis externa");
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/patients/p1/clinical-entries/d1?firmada=1",
      ),
    );
  });

  // El diálogo tapa la cabecera con las alergias justo al dar por bueno el
  // tratamiento.
  it("el resumen enseña las alergias del paciente", async () => {
    renderForm({
      currentUserId: "u1",
      patientAllergies: {
        drugAllergies: "Penicilina (urticaria)",
        drugAllergiesStatus: "registradas",
        drugAllergiesReviewedAt: null,
      },
    });
    fireEvent.click(signButton());
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      /Alergias del paciente\s*Penicilina \(urticaria\)/,
    );
  });

  it("y avisa si no consta que se le haya preguntado", async () => {
    renderForm({
      currentUserId: "u1",
      patientAllergies: {
        drugAllergies: null,
        drugAllergiesStatus: "sin_preguntar",
        drugAllergiesReviewedAt: null,
      },
    });
    fireEvent.click(signButton());
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "No consta si tiene alergias.",
    );
  });

  // Revisión de UX (bloque A3): el resumen abría con el foco en «Sin alergias
  // conocidas», y un Intro de más lo anotaba en la ficha.
  it("el resumen abre con el foco en el título, no en «Sin alergias conocidas»", async () => {
    renderForm({
      currentUserId: "u1",
      patientId: "p1",
      patientAllergies: {
        drugAllergies: null,
        drugAllergiesStatus: "sin_preguntar",
        drugAllergiesReviewedAt: null,
      },
    });
    fireEvent.click(signButton());
    const dialog = within(await screen.findByRole("dialog"));
    await waitFor(() =>
      expect(
        dialog.getByRole("heading", {
          name: "¿Finalizar y firmar la consulta?",
        }),
      ).toHaveFocus(),
    );
    expect(
      dialog.getByRole("button", { name: "Sin alergias conocidas" }),
    ).not.toHaveFocus();
  });

  it("se contesta desde el resumen, sin firmar con la alergia a medias", async () => {
    const action = renderForm({
      currentUserId: "u1",
      patientId: "p1",
      patientAllergies: {
        drugAllergies: null,
        drugAllergiesStatus: "sin_preguntar",
        drugAllergiesReviewedAt: null,
      },
    });
    fireEvent.click(signButton());
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Anotar alergia" }));
    expect(dialog.getByRole("button", { name: "Firmar" })).toBeDisabled();
    fireEvent.change(
      dialog.getByRole("textbox", { name: "Alergias medicamentosas" }),
      { target: { value: "Penicilina" } },
    );
    fireEvent.click(dialog.getByRole("button", { name: "Guardar alergia" }));
    await waitFor(() =>
      expect(recordAllergies).toHaveBeenCalledWith("p1", "Penicilina"),
    );
    await waitFor(() =>
      expect(dialog.getByRole("button", { name: "Firmar" })).toBeEnabled(),
    );
    // Guardar la alergia no envía la consulta.
    expect(action).not.toHaveBeenCalled();
  });

  it("«Seguir editando» cierra el resumen sin firmar", async () => {
    const action = renderForm({ currentUserId: "u1" });
    fireEvent.click(signButton());
    fireEvent.click(
      await screen.findByRole("button", { name: "Seguir editando" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(action).not.toHaveBeenCalled();
  });

  it("si el responsable es otra persona, no deja firmar y explica quién firma", () => {
    const action = renderForm({
      currentUserId: "u9",
      initialValues: { practitionerUserId: "u2", authorUserId: "u9" },
    });
    expect(signButton()).toBeDisabled();
    expect(
      screen.getByText(
        "La firma Dr. Luis Gómez con su propia cuenta. Guarda el borrador y avísale.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Guardar borrador" }),
    ).toBeEnabled();
    expect(action).not.toHaveBeenCalled();
  });

  it("sin responsable elegido pide elegirlo", () => {
    renderForm({
      currentUserId: "u9",
      responsible: { ...RESPONSIBLE, defaultId: null, source: null },
    });
    expect(signButton()).toBeDisabled();
    expect(
      screen.getByText(
        "Elige el profesional responsable: es quien firma la consulta.",
      ),
    ).toBeInTheDocument();
  });

  it("al elegirse a sí mismo como responsable, ya puede firmar", () => {
    renderForm({
      currentUserId: "u2",
      responsible: { ...RESPONSIBLE, defaultId: null, source: null },
    });
    fireEvent.change(screen.getByLabelText("Profesional responsable"), {
      target: { value: "u2" },
    });
    expect(signButton()).toBeEnabled();
  });

  it("con el responsable bloqueado, el selector no se cambia y dice por qué", () => {
    renderForm({
      currentUserId: "u1",
      initialValues: { practitionerUserId: "u1", authorUserId: "u9" },
      responsible: {
        ...RESPONSIBLE,
        lockedHint: "Solo un administrador puede reasignarla.",
      },
    });
    expect(screen.getByLabelText("Profesional responsable")).toBeDisabled();
    expect(
      screen.getByText("Solo un administrador puede reasignarla."),
    ).toBeInTheDocument();
    expect(signButton()).toBeEnabled();
  });

  it("si la consulta sale de una cita, el resumen avisa de que se completa", async () => {
    renderForm({
      currentUserId: "u1",
      initialValues: { practitionerUserId: "u1", appointmentId: "a1" },
    });
    fireEvent.click(signButton());
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "La cita de la que sale pasará a «Completada».",
    );
  });
});

// Visto en el navegador: tras «Reasignar» (router.refresh) el selector seguía
// con el responsable anterior y el siguiente autoguardado deshacía la
// reasignación.
describe("responsable cambiado desde fuera (reasignación)", () => {
  it("el formulario adopta el nuevo responsable al refrescarse la página", () => {
    const form = (practitionerUserId: string) => (
      <DraftScopeProvider scope="t1:u1">
        <ClinicalEntryForm
          action={vi.fn<Action>()}
          draftKey="draft:d1"
          initialValues={
            {
              visitDate: "2026-12-17T09:30:00.000Z",
              practitionerUserId,
            } as ClinicalEntry
          }
          responsible={RESPONSIBLE}
          signing={{ currentUserId: "u2" }}
          serverDraft={{
            draftId: "d1",
            save: vi
              .fn<() => Promise<DraftSaveResult>>()
              .mockResolvedValue({ id: "d1" }),
          }}
        />
      </DraftScopeProvider>
    );
    const { rerender } = render(form("u1"));
    const select = screen.getByLabelText(
      "Profesional responsable",
    ) as HTMLSelectElement;
    expect(select.value).toBe("u1");
    rerender(form("u2"));
    expect(select.value).toBe("u2");
    // Y ahora puede firmar quien pasó a ser responsable.
    expect(signButton()).toBeEnabled();
  });
});
