import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import { getLastVisit } from "@/lib/last-visit";
import type { ClinicalEntry } from "@/lib/types";
import { LastVisitSummary } from "./last-visit-summary";

const entry = (over: Partial<ClinicalEntry>) =>
  ({
    id: "e1",
    patientId: "p1",
    status: "firmada",
    visitDate: "2026-12-12T09:30:00.000Z",
    chiefComplaint: "<p>Dolor de oído</p>",
    diagnosis: "Otitis externa",
    treatment: "<p>Gotas cada 8 horas</p>",
    practitionerName: "Marina Vidal",
    practitionerHonorific: "Dra.",
    ...over,
  }) as ClinicalEntry;

beforeEach(() => {
  apiFetch.mockReset();
});

describe("última consulta, mientras se escribe la revisión", () => {
  it("es la más reciente ya cerrada: un borrador no cuenta", async () => {
    apiFetch.mockResolvedValue({
      data: [entry({ id: "borrador", status: "borrador" }), entry({})],
    });
    expect((await getLastVisit("p1"))?.id).toBe("e1");
  });

  it("no hay si es la primera consulta del paciente", async () => {
    apiFetch.mockResolvedValue({ data: [] });
    expect(await getLastVisit("p1")).toBeNull();
  });

  it("enseña fecha y diagnóstico plegada, y dentro motivo y tratamiento", () => {
    const { container } = render(
      <LastVisitSummary entry={entry({})} template="orl" />,
    );
    const summary = container.querySelector("summary");
    expect(summary).toHaveTextContent(/Última consulta: 12 dic 2026/);
    expect(summary).toHaveTextContent("Otitis externa");
    expect(screen.getByText("Dolor de oído")).toBeInTheDocument();
    expect(screen.getByText("Gotas cada 8 horas")).toBeInTheDocument();
    // En otra pestaña, para no dejar a medias la que se escribe.
    expect(
      screen.getByRole("link", { name: /Ver la consulta completa/ }),
    ).toHaveAttribute("target", "_blank");
  });
});
