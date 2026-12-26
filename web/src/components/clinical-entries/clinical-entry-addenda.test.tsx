import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClinicalEntryAddendum } from "@/lib/types";
import { ClinicalEntryAddenda } from "./clinical-entry-addenda";

const addAction = vi.fn();
const listAction = vi.fn();
vi.mock("@/lib/actions/clinical-entries", () => ({
  addClinicalEntryAddendumAction: (...args: unknown[]) => addAction(...args),
  listClinicalEntryAddendaAction: (...args: unknown[]) => listAction(...args),
}));

function addendum(
  id: string,
  overrides: Partial<ClinicalEntryAddendum> = {},
): ClinicalEntryAddendum {
  return {
    id,
    clinicalEntryId: "e1",
    authorUserId: "u2",
    authorName: "Luis Gómez",
    reason: "Resultado recibido",
    content: "Audiometría normal",
    createdAt: "2026-12-17T09:15:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  listAction.mockResolvedValue({ addenda: [] });
});

describe("ClinicalEntryAddenda", () => {
  it("lista cada adenda con autor, fecha, hora y motivo", () => {
    render(
      <ClinicalEntryAddenda
        patientId="p1"
        entryId="e1"
        canAdd={false}
        initialAddenda={[addendum("a1")]}
      />,
    );
    expect(screen.getByText("Luis Gómez")).toBeInTheDocument();
    expect(screen.getByText(/17 dic 2026, 10:15/)).toBeInTheDocument();
    expect(screen.getByText("Resultado recibido")).toBeInTheDocument();
    expect(screen.getByText("Audiometría normal")).toBeInTheDocument();
    expect(listAction).not.toHaveBeenCalled();
  });

  it("sin adendas y sin permiso para añadir, no ocupa sitio", () => {
    const { container } = render(
      <ClinicalEntryAddenda
        patientId="p1"
        entryId="e1"
        canAdd={false}
        initialAddenda={[]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("sin la lista inicial, la pide al montar (panel de la ficha)", async () => {
    listAction.mockResolvedValue({ addenda: [addendum("a1")] });
    render(<ClinicalEntryAddenda patientId="p1" entryId="e1" canAdd />);
    expect(await screen.findByText("Audiometría normal")).toBeInTheDocument();
    expect(listAction).toHaveBeenCalledWith("e1");
  });

  it("añadir una adenda pide motivo y texto, y la muestra al guardar", async () => {
    addAction.mockResolvedValue({
      addendum: addendum("a2", {
        reason: "Corrección del lado",
        content: "Es el oído izquierdo",
      }),
    });
    render(
      <ClinicalEntryAddenda
        patientId="p1"
        entryId="e1"
        canAdd
        initialAddenda={[]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Añadir adenda" }));
    expect(screen.getByLabelText("Motivo")).toBeRequired();
    expect(screen.getByLabelText("Adenda")).toBeRequired();
    fireEvent.change(screen.getByLabelText("Motivo"), {
      target: { value: "Corrección del lado" },
    });
    fireEvent.change(screen.getByLabelText("Adenda"), {
      target: { value: "Es el oído izquierdo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar adenda" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(addAction).toHaveBeenCalledTimes(1);
    const [patientId, entryId, , formData] = addAction.mock.calls[0] as [
      string,
      string,
      unknown,
      FormData,
    ];
    expect([patientId, entryId]).toEqual(["p1", "e1"]);
    expect(formData.get("reason")).toBe("Corrección del lado");
    expect(screen.getByText("Es el oído izquierdo")).toBeInTheDocument();
  });

  it("si el servidor la rechaza, lo dice y no la añade", async () => {
    addAction.mockResolvedValue({ error: "Forbidden resource" });
    render(
      <ClinicalEntryAddenda
        patientId="p1"
        entryId="e1"
        canAdd
        initialAddenda={[]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Añadir adenda" }));
    fireEvent.change(screen.getByLabelText("Motivo"), {
      target: { value: "Motivo" },
    });
    fireEvent.change(screen.getByLabelText("Adenda"), {
      target: { value: "Texto" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar adenda" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Forbidden resource",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
