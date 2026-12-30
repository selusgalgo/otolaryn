import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ArrowLink } from "@/components/ui/icon-row";
import { groupDrafts } from "@/lib/home-day";
import type { TodayDashboard } from "@/lib/types";
import { DraftsCard } from "./drafts-card";
import { EntriesCard } from "./entries-card";

type Draft = NonNullable<TodayDashboard["drafts"]>[number];
const draft = (id: string, practitionerUserId: string): Draft =>
  ({
    id,
    patientId: `p${id}`,
    patientName: `Paciente ${id}`,
    authorUserId: practitionerUserId,
    practitionerUserId,
    practitionerName: practitionerUserId,
    practitionerHonorific: "Dra.",
    visitDate: "2030-01-09T10:00:00Z",
    chiefComplaint: "Dolor de oído",
    status: "borrador",
    draftUpdatedAt: "2030-01-09T10:30:00Z",
  }) as unknown as Draft;

describe("borradores pendientes", () => {
  it("cada borrador es una fila entera que lleva a él, y dice si se continúa o solo se ve", () => {
    render(
      <DraftsCard
        groups={groupDrafts([draft("1", "yo"), draft("2", "otra")])}
        currentUserId="yo"
      />,
    );
    const mine = screen.getByRole("link", { name: /^Paciente 1/ });
    expect(mine).toHaveAttribute("href", "/patients/p1/clinical-entries/1");
    expect(mine).toHaveAccessibleName(/Dolor de oído.*Continuar borrador$/);
    expect(within(mine).getByText("Continuar borrador")).toHaveClass("sr-only");
    expect(mine).toHaveClass("row-bleed", "min-h-14", "focus-visible:ring-2");
    expect(mine).not.toHaveClass("hover:underline");
    expect(mine.querySelector("[data-slot=tint-icon]")).toHaveAttribute(
      "data-tint",
      "lilac",
    );
    expect(
      screen.getByRole("link", { name: /^Paciente 2/ }),
    ).toHaveAccessibleName(/Ver borrador$/);
  });
});

describe("consultas de hoy", () => {
  it("cada consulta es una fila con su icono, y la fecha va debajo", () => {
    render(
      <EntriesCard
        title="Otras consultas de hoy"
        entries={[
          {
            id: "9",
            patientId: "p9",
            patientName: "Paciente 9",
            chiefComplaint: "Revisión",
            visitDate: "2030-01-15T09:00:00Z",
          } as unknown as NonNullable<
            TodayDashboard["clinicalEntries"]
          >[number],
        ]}
      />,
    );
    const row = screen.getByRole("link", { name: /^Paciente 9 · Revisión/ });
    expect(row).toHaveAttribute("href", "/patients/p9/clinical-entries/9");
    expect(row).toHaveTextContent("15 ene 2030");
    expect(row.querySelector("[data-slot=tint-icon]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

describe("enlace con flecha", () => {
  it("lleva a otra pantalla sin subrayado, con el mismo nombre y 44 px de alto", () => {
    render(<ArrowLink href="/appointments">Ver el mes en la Agenda</ArrowLink>);
    const link = screen.getByRole("link", { name: "Ver el mes en la Agenda" });
    expect(link).toHaveAttribute("href", "/appointments");
    expect(link).toHaveClass("min-h-11", "focus-visible:ring-2");
    expect(link.className).not.toMatch(/underline/);
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
