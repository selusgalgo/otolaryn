import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftScopeProvider } from "@/components/layout/draft-scope";
import type {
  ClinicalEntryFormState,
  DraftSaveResult,
  DraftValues,
} from "@/lib/actions/clinical-entries";
import { buildDraftKey } from "@/lib/drafts";
import type { ClinicalEntry } from "@/lib/types";
import {
  ClinicalEntryForm,
  type ResponsibleField,
} from "./clinical-entry-form";

const push = vi.fn();
const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: toastSuccess } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/patients/p1/clinical-entries/new",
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

const SCOPE = "t1:u1";
const KEY = buildDraftKey(SCOPE, "new:p1");
const TICK = 16_000;

type Save = (
  draftId: string | null,
  values: DraftValues,
) => Promise<DraftSaveResult>;
type Discard = (draftId: string) => Promise<{ error?: string }>;
type Finalize = (
  draftId: string,
  prev: ClinicalEntryFormState,
  formData: FormData,
) => Promise<ClinicalEntryFormState>;

function renderForm(opts: {
  save: Save;
  finalize?: Finalize;
  action?: (
    prev: ClinicalEntryFormState,
    fd: FormData,
  ) => Promise<ClinicalEntryFormState>;
  draftId?: string;
  savedAt?: string | null;
  initialValues?: Partial<ClinicalEntry>;
  discard?: Discard;
  cancelHref?: string;
  exitHref?: string;
  responsible?: ResponsibleField;
}) {
  return render(
    <DraftScopeProvider scope={SCOPE}>
      <ClinicalEntryForm
        action={opts.action ?? vi.fn().mockResolvedValue({})}
        draftKey="new:p1"
        initialValues={opts.initialValues as ClinicalEntry | undefined}
        cancelHref={opts.cancelHref}
        exitHref={opts.exitHref}
        responsible={opts.responsible}
        serverDraft={{
          draftId: opts.draftId,
          savedAt: opts.savedAt,
          save: opts.save,
          finalize: opts.finalize,
          discard: opts.discard,
        }}
      />
    </DraftScopeProvider>,
  );
}

const write = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function tick(ms = TICK) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  push.mockClear();
  toastSuccess.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("ClinicalEntryForm — borrador en el servidor (solo altas)", () => {
  it("no crea ningún borrador mientras no se ha escrito nada", async () => {
    const save = vi.fn<Save>();
    renderForm({ save });
    await tick();
    expect(save).not.toHaveBeenCalled();
  });

  it("el primer autoguardado crea el borrador y los siguientes lo actualizan", async () => {
    const save = vi
      .fn<Save>()
      .mockResolvedValue({ id: "d1", savedAt: new Date().toISOString() });
    renderForm({ save });

    write("Diagnóstico", "Otitis");
    await tick();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toBeNull();
    expect(save.mock.calls[0][1]).toMatchObject({ diagnosis: "Otitis" });

    write("Diagnóstico", "Otitis media");
    await tick();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0]).toBe("d1");
    expect(save.mock.calls[1][1]).toMatchObject({ diagnosis: "Otitis media" });
  });

  it("no reenvía lo que el servidor ya tiene", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    renderForm({ save });
    write("Diagnóstico", "Rinitis");
    await tick();
    await tick();
    await tick();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("una vez en el servidor, sobra la copia local (sin texto clínico duplicado en el navegador)", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    renderForm({ save });
    write("Diagnóstico", "Faringitis");
    await tick();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("si el servidor falla avisa y el borrador local sigue siendo la red de seguridad", async () => {
    const save = vi.fn<Save>().mockResolvedValue({
      sessionExpired: true,
      error: "Tu sesión ha caducado.",
    });
    renderForm({ save });
    write("Diagnóstico", "Sinusitis");
    await tick();
    expect(
      screen.getByText(
        /Tu sesión ha caducado: lo escrito se conserva en este dispositivo/,
      ),
    ).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(KEY)!).fields.diagnosis).toBe(
      "Sinusitis",
    );
  });

  it("al abrir un borrador existente no se reenvía (no renueva su caducidad) hasta que se edita", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d9" });
    renderForm({
      save,
      draftId: "d9",
      initialValues: {
        id: "d9",
        visitDate: "2026-11-02T10:30:00.000Z",
        chiefComplaint: "Tos",
        diagnosis: "Bronquitis",
      } as Partial<ClinicalEntry>,
    });
    await tick();
    expect(save).not.toHaveBeenCalled();

    write("Diagnóstico", "Bronquitis aguda");
    await tick();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toBe("d9");
  });

  it("firmar tras crearse el borrador firma ESE borrador y no crea una consulta aparte", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    const create = vi
      .fn()
      .mockResolvedValue({ success: true, redirectTo: "/creada" });
    const finalize = vi.fn<Finalize>().mockResolvedValue({
      success: true,
      redirectTo: "/patients/p1/clinical-entries/d1",
    });
    renderForm({ save, action: create, finalize });

    write("Diagnóstico", "Amigdalitis");
    await tick();

    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Guardar consulta" }));
    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith("/patients/p1/clinical-entries/d1"),
    );

    expect(finalize).toHaveBeenCalledTimes(1);
    expect(finalize.mock.calls[0][0]).toBe("d1");
    expect(create).not.toHaveBeenCalled();
  });

  it("sin borrador previo, firmar crea la consulta directamente", async () => {
    const save = vi.fn<Save>();
    const create = vi
      .fn()
      .mockResolvedValue({ success: true, redirectTo: "/creada" });
    const finalize = vi.fn<Finalize>();
    renderForm({ save, action: create, finalize });

    write("Diagnóstico", "Escrito y firmado antes del primer autoguardado");
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Guardar consulta" }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/creada"));
    expect(create).toHaveBeenCalledTimes(1);
    expect(finalize).not.toHaveBeenCalled();
  });

  it("«Guardar borrador» sincroniza al momento sin esperar al temporizador", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    renderForm({ save });
    write("Diagnóstico", "Urgente");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("draft-status")).toHaveTextContent(
      /Borrador guardado a las/,
    );
  });

  // Fase 1 · borradores: la hora del guardado, junto a los botones.
  it("«Borrador guardado a las HH:MM» está junto a los botones de guardar, en hora de la clínica", async () => {
    const save = vi.fn<Save>();
    renderForm({
      save,
      draftId: "d1",
      savedAt: "2026-12-16T09:05:00.000Z",
    });
    const status = screen.getByTestId("draft-status");
    expect(status).toHaveTextContent("Borrador guardado a las 10:05");
    const saveButton = screen.getByRole("button", { name: "Guardar borrador" });
    expect(status.parentElement).toBe(saveButton.parentElement);
  });

  it("no dice en ningún sitio que el borrador vaya a borrarse solo", () => {
    renderForm({ save: vi.fn<Save>(), draftId: "d1", savedAt: null });
    expect(document.body.textContent).not.toMatch(/se borra|caduca|10 días/i);
    expect(screen.getByTestId("draft-status")).toHaveTextContent(
      "Se guarda solo, como borrador, mientras escribes",
    );
  });
});

// Fase 1 · autoría: el profesional responsable se elige en el formulario.
describe("ClinicalEntryForm — «Profesional responsable»", () => {
  const RESPONSIBLE: ResponsibleField = {
    options: [
      { id: "doc-cita", label: "Dra. Ana Pérez" },
      { id: "doc-otro", label: "Dr. Luis Gil" },
    ],
    defaultId: "doc-cita",
    source: "cita",
  };

  it("deja elegido el profesional de la cita y lo explica", () => {
    renderForm({ save: vi.fn<Save>(), responsible: RESPONSIBLE });
    const select = screen.getByLabelText("Profesional responsable");
    expect(select).toHaveValue("doc-cita");
    expect(select).toBeRequired();
    expect(
      screen.getByText(/Es el profesional de la cita de hoy/),
    ).toBeInTheDocument();
  });

  it("sin cita y sin pasar consulta, obliga a elegir", () => {
    renderForm({
      save: vi.fn<Save>(),
      responsible: { ...RESPONSIBLE, defaultId: null, source: null },
    });
    expect(screen.getByLabelText("Profesional responsable")).toHaveValue("");
    expect(
      screen.getByText(/elige quién es el profesional responsable/),
    ).toBeInTheDocument();
  });

  it("cambiar el responsable guarda el borrador del servidor con él", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    renderForm({ save, responsible: RESPONSIBLE });
    write("Diagnóstico", "Otitis");
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Profesional responsable"), {
        target: { value: "doc-otro" },
      });
    });
    expect(save).toHaveBeenLastCalledWith(
      null,
      expect.objectContaining({ practitionerId: "doc-otro" }),
    );
  });
});

// Revisión de UX (bloque A1): «Guardar borrador» guardaba sin decirlo ni salir,
// y quien quería irse pulsaba «Cancelar», que lo borraba todo.
describe("ClinicalEntryForm — «Guardar y salir»", () => {
  const exitButton = () =>
    screen.getByRole("button", { name: "Guardar y salir" });
  const click = (el: HTMLElement) => act(async () => fireEvent.click(el));

  it("guarda en el servidor, lo dice y vuelve a la ficha", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    renderForm({ save, exitHref: "/patients/p1" });
    write("Diagnóstico", "Otitis");

    await click(exitButton());

    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][1]).toMatchObject({ diagnosis: "Otitis" });
    expect(toastSuccess).toHaveBeenCalledWith("Borrador guardado.");
    expect(push).toHaveBeenCalledWith("/patients/p1");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("si el guardado falla no sale: lo dice y conserva lo escrito", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ error: "Sin red" });
    renderForm({ save, exitHref: "/patients/p1" });
    write("Diagnóstico", "Otitis");

    await click(exitButton());

    expect(push).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByTestId("draft-status")).toHaveTextContent("Sin red");
    expect(screen.getByLabelText("Diagnóstico")).toHaveValue("Otitis");
    expect(localStorage.getItem(KEY)).not.toBeNull();
    expect(exitButton()).toBeEnabled();
  });

  it("sin nada escrito sale sin crear borrador ni decir que guardó", async () => {
    const save = vi.fn<Save>();
    renderForm({ save, exitHref: "/patients/p1" });

    await click(exitButton());

    expect(save).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/patients/p1");
  });

  it("un borrador abierto sin cambios sale sin volver a guardarlo", async () => {
    const save = vi.fn<Save>();
    renderForm({
      save,
      exitHref: "/patients/p1",
      draftId: "d1",
      savedAt: "2026-12-16T09:05:00.000Z",
    });

    await click(exitButton());

    expect(save).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/patients/p1");
  });

  it("sin exitHref el botón sigue siendo «Guardar borrador» y no sale", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    renderForm({ save });
    write("Diagnóstico", "Otitis");
    await click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(push).not.toHaveBeenCalled();
  });
});

describe("ClinicalEntryForm — «Descartar consulta» en el alta", () => {
  const cancelButton = () =>
    screen.getByRole("button", { name: "Descartar consulta" });
  const confirm = () =>
    screen.getByRole("button", { name: "Descartar y salir" });
  const click = (el: HTMLElement) => act(async () => fireEvent.click(el));
  const renderCancel = (opts: Parameters<typeof renderForm>[0]) =>
    renderForm({ cancelHref: "/patients/p1", ...opts });

  it("sin escribir, navega sin diálogo y no llama a save ni a discard", async () => {
    const save = vi.fn<Save>();
    const discard = vi.fn<Discard>();
    renderCancel({ save, discard });

    await click(cancelButton());

    expect(push).toHaveBeenCalledWith("/patients/p1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
  });

  it("tras un autoguardado, confirmar descarta el borrador y al desmontar no queda nada", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    const discard = vi.fn<Discard>().mockResolvedValue({});
    const { unmount } = renderCancel({ save, discard });
    write("Diagnóstico", "Otitis");
    await tick();
    // Escrito después del autoguardado: sin settledRef, desmontar lo
    // volvería a guardar.
    write("Diagnóstico", "Otitis media");

    await click(cancelButton());
    expect(screen.getByText("¿Descartar esta consulta?")).toBeInTheDocument();
    await click(confirm());

    expect(discard).toHaveBeenCalledWith("d1");
    expect(push).toHaveBeenCalledWith("/patients/p1");
    unmount();
    await tick();
    expect(save).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("escrito pero sin borrador en el servidor: no llama a discard y no deja copia", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ error: "Sin red" });
    const discard = vi.fn<Discard>();
    const { unmount } = renderCancel({ save, discard });
    write("Diagnóstico", "Rinitis");
    await tick();
    expect(localStorage.getItem(KEY)).not.toBeNull();

    await click(cancelButton());
    await click(confirm());

    expect(discard).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/patients/p1");
    unmount();
    expect(save).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("con un guardado en vuelo espera a que termine y descarta el id que devuelve", async () => {
    let resolveSave!: (r: DraftSaveResult) => void;
    const save = vi.fn<Save>().mockReturnValue(
      new Promise<DraftSaveResult>((resolve) => {
        resolveSave = resolve;
      }),
    );
    const discard = vi.fn<Discard>().mockResolvedValue({});
    renderCancel({ save, discard });
    write("Diagnóstico", "Sinusitis");
    await tick();
    expect(save).toHaveBeenCalledTimes(1);

    await click(cancelButton());
    await click(confirm());
    expect(discard).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    await act(async () => resolveSave({ id: "d2" }));

    expect(discard).toHaveBeenCalledWith("d2");
    expect(push).toHaveBeenCalledWith("/patients/p1");
  });

  it("si descartar falla, lo dice, no navega, conserva el texto y el autoguardado sigue", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    const discard = vi
      .fn<Discard>()
      .mockResolvedValue({ error: "No se pudo descartar." });
    renderCancel({ save, discard });
    write("Diagnóstico", "Otitis");
    await tick();

    await click(cancelButton());
    await click(confirm());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se pudo descartar.",
    );
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Diagnóstico")).toHaveValue("Otitis");

    await click(screen.getByRole("button", { name: "Seguir escribiendo" }));
    write("Diagnóstico", "Otitis media");
    await tick();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0]).toBe("d1");
  });

  it("«Seguir escribiendo» no borra ni navega", async () => {
    const save = vi.fn<Save>().mockResolvedValue({ id: "d1" });
    const discard = vi.fn<Discard>();
    renderCancel({ save, discard });
    write("Diagnóstico", "Otitis");
    await tick();

    await click(cancelButton());
    await click(screen.getByRole("button", { name: "Seguir escribiendo" }));

    expect(discard).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Diagnóstico")).toHaveValue("Otitis");
  });

  it("una copia local antigua que se ofrece recuperar sobrevive a cancelar sin escribir", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        savedAt: Date.now() - 60 * 60 * 1000,
        fields: { diagnosis: "Antigua" },
      }),
    );
    const save = vi.fn<Save>();
    const { unmount } = renderCancel({ save, discard: vi.fn<Discard>() });
    expect(
      screen.getByText(/Hay un borrador autoguardado/),
    ).toBeInTheDocument();

    await click(cancelButton());

    expect(push).toHaveBeenCalledWith("/patients/p1");
    unmount();
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  it("sin cancelHref ni onCancel no hay botón de cancelar ni de descartar", () => {
    renderForm({ save: vi.fn<Save>() });
    expect(
      screen.queryByRole("button", { name: "Cancelar" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Descartar consulta" }),
    ).not.toBeInTheDocument();
  });

  // «Cancelar» sonaba a «salir sin más» y borraba la consulta.
  it("el botón que borra no se llama «Cancelar»", () => {
    renderCancel({ save: vi.fn<Save>(), discard: vi.fn<Discard>() });
    expect(cancelButton()).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancelar" }),
    ).not.toBeInTheDocument();
  });
});
