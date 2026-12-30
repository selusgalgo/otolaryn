import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/actions/clinical-entries", () => ({
  discardClinicalEntryDraftAction: vi.fn(),
  recordConsultaOpenedAction: vi.fn(),
}));

import { PatientHistoryCard, type HistoryViewer } from "./patient-history-card";
import { buildPatientHistory, type HistoryFilter } from "@/lib/patient-history";
import type { Appointment, ClinicalEntry, Paginated } from "@/lib/types";

const VIEWER: HistoryViewer = {
  id: "u1",
  canViewContent: true,
  canDiscardOthersDrafts: false,
  onlyOwnAppointments: false,
};

const entry = (over: Partial<ClinicalEntry>) =>
  ({
    id: "c1",
    visitDate: "2026-12-17T16:00:00Z",
    status: "firmada",
    chiefComplaint: "<p>Disfonía de 2 semanas</p>",
    authorUserId: "u1",
    practitionerUserId: "u1",
    practitionerName: "Elena Ruiz",
    practitionerHonorific: "Dra.",
    appointmentId: null,
    draftUpdatedAt: null,
    ...over,
  }) as ClinicalEntry;

const appt = (over: Partial<Appointment>) =>
  ({
    id: "a1",
    scheduledAt: "2026-12-17T16:00:00Z",
    durationMinutes: 30,
    status: "completed",
    practitionerName: "Elena Ruiz",
    practitionerHonorific: "Dra.",
    outOfHoursUrgent: false,
    ...over,
  }) as Appointment;

const page = <T,>(data: T[], over: Partial<Paginated<T>> = {}) => ({
  data,
  total: data.length,
  page: 1,
  pageSize: 50,
  ...over,
});

function renderCard({
  entries = page<ClinicalEntry>([]),
  upcoming = page<Appointment>([]),
  past = page<Appointment>([]),
  agenda = true,
  viewer = {},
  filter,
}: {
  filter?: HistoryFilter;
  entries?: Paginated<ClinicalEntry>;
  upcoming?: Paginated<Appointment>;
  past?: Paginated<Appointment>;
  agenda?: boolean;
  viewer?: Partial<HistoryViewer>;
}) {
  const appointments = agenda ? { upcoming, past } : null;
  render(
    <PatientHistoryCard
      patientId="p1"
      history={buildPatientHistory({ entries, appointments })}
      entries={entries}
      appointments={appointments}
      viewer={{ ...VIEWER, ...viewer }}
      filter={filter}
    />,
  );
}

const before = () =>
  screen.getByRole("region", { name: "Consultas y citas anteriores" });
const next = () => screen.getByRole("region", { name: "Próximas citas" });

describe("PatientHistoryCard", () => {
  it("una visita sale una sola vez: la consulta, con el enlace a su cita", () => {
    renderCard({
      entries: page([entry({ appointmentId: "a1" })]),
      past: page([appt({})]),
    });
    const rows = within(before()).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    const row = within(rows[0]);
    expect(row.getByText("Disfonía de 2 semanas")).toBeTruthy();
    expect(row.getByText("Firmada")).toBeTruthy();
    expect(
      row.getByRole("link", { name: /^Cita a las 17:00/ }),
    ).toHaveAttribute("href", "/appointments/a1");
    expect(
      row.getByRole("link", { name: /^Ver la consulta del 17 dic 2026/ }),
    ).toHaveAttribute("href", "/patients/p1/clinical-entries/c1");
    expect(screen.getByText("1 consulta · 1 cita")).toBeTruthy();
  });

  it("las citas por llegar van arriba, y si no hay lo dice", () => {
    renderCard({
      upcoming: page([
        appt({
          id: "prox",
          scheduledAt: "2031-01-03T09:00:00Z",
          status: "scheduled",
          appointmentTypeName: "Revisión",
        }),
      ]),
    });
    expect(within(next()).getByText("Programada")).toBeTruthy();
    expect(
      within(next()).getByText(/Cita a las 10:00 · Revisión/),
    ).toBeTruthy();
    expect(
      within(before()).getByText("Sin consultas ni citas anteriores."),
    ).toBeTruthy();
  });

  it("una consulta anterior a la firma no se presenta como firmada", () => {
    renderCard({ entries: page([entry({ status: "historica" })]) });
    expect(within(before()).queryByText("Firmada")).toBeNull();
    expect(within(next()).getByText("Ninguna.")).toBeTruthy();
  });

  it("borrador propio: «Continuar» y descartar; ajeno: solo verlo", () => {
    const draft = {
      status: "borrador",
      draftUpdatedAt: "2026-12-17T17:00:00Z",
      chiefComplaint: null,
    } as const;
    renderCard({
      entries: page([
        entry({ id: "mio", ...draft }),
        entry({
          id: "ajeno",
          ...draft,
          authorUserId: "u2",
          practitionerUserId: "u2",
        }),
      ]),
    });
    const [mine, other] = within(before()).getAllByRole("listitem");
    expect(
      within(mine).getByRole("link", { name: /^Continuar el borrador/ }),
    ).toBeTruthy();
    // Descartar va en el menú de la fila, no como una papelera a la vista.
    expect(
      within(mine).getByRole("button", {
        name: "Más acciones para este borrador",
      }),
    ).toBeTruthy();
    expect(
      within(other).getByRole("link", { name: /^Ver el borrador/ }),
    ).toBeTruthy();
    expect(
      within(other).queryByRole("button", {
        name: "Más acciones para este borrador",
      }),
    ).toBeNull();
  });

  it("recepción ve fecha y profesional, nunca el motivo", () => {
    renderCard({
      entries: page([entry({})]),
      viewer: { canViewContent: false },
    });
    expect(within(before()).getByText("Consulta")).toBeTruthy();
    expect(within(before()).getByText("Dra. Elena Ruiz")).toBeTruthy();
    expect(screen.queryByText(/Disfonía/)).toBeNull();
  });

  it("dice qué citas no se enseñan: las de otros y las que no caben", () => {
    renderCard({
      past: page([appt({})], { total: 130 }),
      viewer: { onlyOwnAppointments: true },
    });
    expect(
      screen.getByText(
        "De las citas, solo se muestran las tuyas. Citas pasadas: se muestran las 1 más recientes de 130.",
      ),
    ).toBeTruthy();
  });

  it("sin acceso a la Agenda no habla de citas", () => {
    renderCard({ entries: page([entry({})]), agenda: false });
    expect(screen.queryByRole("region", { name: "Próximas citas" })).toBeNull();
    expect(screen.getByText("1 consulta")).toBeTruthy();
  });

  it("con varias páginas enlaza a las más antiguas", () => {
    renderCard({ entries: page([entry({})], { total: 60 }) });
    expect(screen.getByText("Página 1 de 2")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Más antiguas" })).toHaveAttribute(
      "href",
      "/patients/p1?entriesPage=2#historia",
    );
  });
});

// Revisión de UX (bloque B1): la Historia era una lista de citas casi iguales
// en la que las consultas se perdían.
describe("PatientHistoryCard — qué se enseña", () => {
  beforeEach(() => window.history.replaceState(null, "", "/patients/p1"));
  const choose = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const pastCitas = (n: number) =>
    page(
      Array.from({ length: n }, (_, i) =>
        appt({
          id: `a${i}`,
          scheduledAt: `2026-11-${String(28 - i).padStart(2, "0")}T10:00:00Z`,
        }),
      ),
    );
  const mixed = () =>
    renderCard({
      entries: page([entry({})]),
      past: pastCitas(2),
      upcoming: page([
        appt({
          id: "prox",
          scheduledAt: "2031-01-03T09:00:00Z",
          status: "scheduled",
        }),
      ]),
    });

  it("empieza en «Todo», con las tres opciones", () => {
    mixed();
    const group = screen.getByRole("group", {
      name: "Qué se muestra de la historia",
    });
    expect(
      within(group)
        .getAllByRole("button")
        .map((b) => [b.textContent, b.getAttribute("aria-pressed")]),
    ).toEqual([
      ["Todo", "true"],
      ["Consultas", "false"],
      ["Citas", "false"],
    ]);
    expect(within(before()).getAllByRole("listitem")).toHaveLength(3);
  });

  it("«Consultas» deja solo las consultas, sin las citas por llegar, y lo apunta en la dirección", () => {
    mixed();
    choose("Consultas");
    const list = screen.getByRole("region", { name: "Consultas" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Disfonía de 2 semanas")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Próximas citas" })).toBeNull();
    expect(window.location.search).toBe("?historia=consultas");

    choose("Todo");
    expect(window.location.search).toBe("");
    expect(within(before()).getAllByRole("listitem")).toHaveLength(3);
  });

  it("«Citas» deja las citas, también las por llegar", () => {
    mixed();
    choose("Citas");
    const list = screen.getByRole("region", { name: "Citas anteriores" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).queryByText("Disfonía de 2 semanas")).toBeNull();
    expect(within(next()).getAllByRole("listitem")).toHaveLength(1);
  });

  it("llega ya filtrada si la dirección lo pide", () => {
    renderCard({
      entries: page([entry({})]),
      past: pastCitas(2),
      filter: "consultas",
    });
    expect(screen.getByRole("button", { name: "Consultas" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      within(screen.getByRole("region", { name: "Consultas" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(1);
  });

  it("en «Todo» las citas antiguas van plegadas, y se despliegan al pedirlo", () => {
    renderCard({ entries: page([entry({})]), past: pastCitas(8) });
    // La consulta y las tres citas más recientes.
    expect(within(before()).getAllByRole("listitem")).toHaveLength(4);
    const more = screen.getByRole("button", {
      name: "Ver 5 citas más antiguas",
    });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(within(before()).getAllByRole("listitem")).toHaveLength(9);
    fireEvent.click(screen.getByRole("button", { name: "Ver menos citas" }));
    expect(within(before()).getAllByRole("listitem")).toHaveLength(4);
    // La cuenta de arriba no cambia: dice cuántas hay, no cuántas se ven.
    expect(screen.getByText("1 consulta · 8 citas")).toBeTruthy();
  });

  it("con pocas citas no pliega nada", () => {
    renderCard({ past: pastCitas(4) });
    expect(within(before()).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: /citas más/ })).toBeNull();
  });

  it("las páginas siguen con el filtro puesto", () => {
    renderCard({ entries: page([entry({})], { total: 60 }) });
    choose("Consultas");
    expect(screen.getByRole("link", { name: "Más antiguas" })).toHaveAttribute(
      "href",
      "/patients/p1?entriesPage=2&historia=consultas#historia",
    );
  });

  it("sin acceso a la Agenda no hay nada que filtrar", () => {
    renderCard({ entries: page([entry({})]), agenda: false, filter: "citas" });
    expect(
      screen.queryByRole("group", { name: "Qué se muestra de la historia" }),
    ).toBeNull();
    expect(within(before()).getAllByRole("listitem")).toHaveLength(1);
  });

  it("si el filtro no deja nada, lo dice", () => {
    renderCard({ past: pastCitas(1) });
    choose("Consultas");
    expect(screen.getByText("Sin consultas todavía.")).toBeTruthy();
  });
});
