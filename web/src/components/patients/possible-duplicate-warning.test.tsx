import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Patient } from "@/lib/types";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/patients", () => ({
  searchPatientsAction: (...args: unknown[]) => search(...args),
}));

import { PossibleDuplicateWarning } from "./possible-duplicate-warning";

const blank = {
  firstName: "",
  lastName: "",
  dateOfBirth: "",
  documentId: "",
  phone: "",
};

function patient(overrides: Partial<Patient>): Patient {
  return {
    id: "p1",
    firstName: "Lucía",
    lastName: "Martín",
    documentId: null,
    dateOfBirth: "2015-03-02",
    phone: "+34 600 123 123",
    phone2: null,
    ...overrides,
  } as Patient;
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("PossibleDuplicateWarning", () => {
  it("avisa si el teléfono ya es de otra ficha, aunque se escriba en otro formato", async () => {
    search.mockResolvedValue([patient({})]);
    render(
      <PossibleDuplicateWarning
        values={{ ...blank, firstName: "Pablo", phone: "600-12-31-23" }}
      />,
    );
    await settle();

    // Busca por las cifras, que encuentran el número con o sin prefijo.
    expect(search).toHaveBeenCalledWith("600123123", 50);
    expect(
      screen.getByText("Puede que este paciente ya esté registrado."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Coincide el teléfono \(puede ser de un familiar\)/),
    ).toBeInTheDocument();
    // Solo avisa: se puede seguir con el alta.
    expect(
      screen.getByText(/puedes continuar con el alta/),
    ).toBeInTheDocument();
  });

  it("también con el segundo teléfono de la ficha", async () => {
    search.mockResolvedValue([
      patient({ phone: "+34 911 000 000", phone2: "600123123" }),
    ]);
    render(
      <PossibleDuplicateWarning values={{ ...blank, phone: "+34600123123" }} />,
    );
    await settle();
    expect(screen.getByText(/Coincide el teléfono/)).toBeInTheDocument();
  });

  it("el documento manda sobre el teléfono como motivo", async () => {
    search.mockResolvedValue([patient({ documentId: "12345678Z" })]);
    render(
      <PossibleDuplicateWarning
        values={{ ...blank, documentId: "12345678z", phone: "600123123" }}
      />,
    );
    await settle();
    expect(screen.getByText(/Coincide el documento/)).toBeInTheDocument();
  });

  it("no avisa con un teléfono a medias ni si el número no coincide", async () => {
    search.mockResolvedValue([patient({})]);
    const { rerender } = render(
      <PossibleDuplicateWarning values={{ ...blank, phone: "600 12" }} />,
    );
    await settle();
    expect(search).not.toHaveBeenCalled();

    rerender(
      <PossibleDuplicateWarning values={{ ...blank, phone: "600 999 999" }} />,
    );
    await settle();
    expect(search).toHaveBeenCalled();
    expect(
      screen.queryByText("Puede que este paciente ya esté registrado."),
    ).not.toBeInTheDocument();
  });
});
