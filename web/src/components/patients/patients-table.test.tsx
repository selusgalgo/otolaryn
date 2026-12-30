import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Patient } from "@/lib/types";
import { PatientsTable } from "./patients-table";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/actions/patients", () => ({
  archivePatientAction: vi.fn(),
  bulkDeletePatientsAction: vi.fn(),
  updatePatientAction: vi.fn(),
}));

const patient = (id: string, extra: Partial<Patient> = {}) =>
  ({
    id,
    firstName: "Prueba",
    lastName: id.toUpperCase(),
    legacyId: "7",
    documentId: null,
    phone: "+34600000000",
    dateOfBirth: null,
    nextAppointment: null,
    ...extra,
  }) as Patient;

const patients = [
  patient("uno", {
    nextAppointment: { id: "a1", scheduledAt: "2027-01-14T09:30:00.000Z" },
  }),
  patient("dos"),
];

function renderTable(
  props: Partial<React.ComponentProps<typeof PatientsTable>> = {},
) {
  render(
    <PatientsTable
      patients={patients}
      showOrigin={false}
      nextAppointmentLabel="Próxima cita"
      emptyMessage="Nada"
      canArchive
      {...props}
    />,
  );
}
const row = (name: string) =>
  screen.getByRole("link", { name }).closest("tr") as HTMLElement;

beforeEach(() => {
  router.push.mockReset();
  window.getSelection()?.removeAllRanges();
});

describe("lista de pacientes", () => {
  it("un clic en cualquier parte de la fila abre su ficha", () => {
    renderTable();
    fireEvent.click(within(row("Prueba DOS")).getAllByText("Sin cita").at(-1)!);
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/patients/dos");
  });

  it("enseña la aseguradora de cada paciente, también si está desactivada", () => {
    renderTable({
      patients: [
        patient("uno", { insuranceEntityId: "i1" }),
        patient("dos", { insuranceEntityId: null }),
      ],
      insuranceOptions: [{ id: "i1", label: "Aseguradora Uno", active: false }],
    });
    expect(row("Prueba UNO")).toHaveTextContent("Aseguradora: Aseguradora Uno");
    expect(row("Prueba DOS")).not.toHaveTextContent(/aseguradora/i);
  });

  it("la aseguradora tiene su columna en pantallas anchas, y sigue bajo el nombre en las demás", () => {
    renderTable({
      patients: [
        patient("uno", { insuranceEntityId: "i1" }),
        patient("dos", { insuranceEntityId: null }),
      ],
      insuranceOptions: [{ id: "i1", label: "Aseguradora Uno", active: true }],
    });
    const header = screen.getByRole("columnheader", { name: "Aseguradora" });
    expect(header).toHaveClass("hidden", "xl:table-cell");
    // La columna va justo después del nombre.
    const headers = screen.getAllByRole("columnheader");
    const index = headers.indexOf(header);
    expect(headers[index - 1]).toHaveTextContent("Nombre");
    const cellOf = (name: string) =>
      within(row(name)).getAllByRole("cell")[index];
    expect(cellOf("Prueba UNO")).toHaveTextContent(/^Aseguradora Uno$/);
    expect(cellOf("Prueba UNO")).toHaveClass("hidden", "xl:table-cell");
    expect(cellOf("Prueba DOS")).toHaveTextContent(/^-$/);
    // Donde no cabe la columna, debajo del nombre.
    expect(
      within(row("Prueba UNO")).getByText("Aseguradora:").closest("div"),
    ).toHaveClass("xl:hidden");
  });

  it("sin la lista de aseguradoras no hay columna", () => {
    renderTable();
    expect(
      screen.queryByRole("columnheader", { name: "Aseguradora" }),
    ).toBeNull();
  });

  it("marcar la casilla o abrir las acciones no lleva a la ficha", () => {
    renderTable();
    const cells = within(row("Prueba UNO"));
    fireEvent.click(
      cells.getByRole("checkbox", { name: "Seleccionar Prueba UNO" }),
    );
    fireEvent.click(cells.getByRole("button", { name: "Editar a Prueba UNO" }));
    // El diálogo se pinta fuera de la tabla, pero sus clics suben por React.
    fireEvent.click(screen.getByRole("dialog"));
    expect(router.push).not.toHaveBeenCalled();
  });

  it("seleccionar texto para copiarlo no abre la ficha", () => {
    renderTable();
    const cell = within(row("Prueba UNO")).getByText("Nº de historia 007");
    window.getSelection()!.selectAllChildren(cell);
    fireEvent.click(cell);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("la próxima cita sale en hora de la clínica", () => {
    renderTable();
    expect(screen.getByRole("columnheader", { name: "Próxima cita" }));
    expect(row("Prueba UNO")).toHaveTextContent(/14 ene.*10:30/);
  });

  it("sin acceso a la Agenda no hay columna de citas", () => {
    renderTable({ nextAppointmentLabel: undefined });
    expect(screen.queryByText("Sin cita")).toBeNull();
    expect(row("Prueba UNO")).not.toHaveTextContent("10:30");
  });
});
