import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UnclosedAppointmentsNotice } from "./unclosed-appointments-notice";
import type { UnclosedAppointment } from "@/lib/types";

vi.mock("@/lib/actions/appointments", () => ({
  setAppointmentStatusAction: vi.fn(() => Promise.resolve({ success: true })),
}));

const cita = (
  id: string,
  extra: Partial<UnclosedAppointment> = {},
): UnclosedAppointment => ({
  id,
  scheduledAt: "2030-01-14T09:00:00+01:00",
  durationMinutes: 30,
  status: "scheduled",
  patientName: `Paciente ${id}`,
  practitionerName: "Ana Pérez",
  practitionerHonorific: "Dra.",
  ...extra,
});

describe("Citas sin cerrar", () => {
  it("no sale si no hay ninguna", () => {
    const { container } = render(
      <UnclosedAppointmentsNotice unclosed={{ total: 0, data: [] }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("cuenta todas y dice cuántas enseña", () => {
    render(
      <UnclosedAppointmentsNotice
        unclosed={{ total: 120, data: [cita("1"), cita("2")] }}
      />,
    );
    expect(screen.getByText("Hay 120 citas sin cerrar")).toBeInTheDocument();
    expect(
      screen.getByText(/Se muestran las 2 más recientes/),
    ).toBeInTheDocument();
    // Las más antiguas no se cuentan: se dice de cuándo son.
    expect(screen.getByText(/en los últimos 30 días/)).toBeInTheDocument();
  });

  it("cada cita lleva quién atiende, su estado y cómo cerrarla", () => {
    render(
      <UnclosedAppointmentsNotice
        unclosed={{ total: 1, data: [cita("1", { status: "arrived" })] }}
      />,
    );
    expect(screen.getByText("Hay 1 cita sin cerrar")).toBeInTheDocument();
    expect(
      screen.getAllByRole("columnheader").map((h) => h.textContent),
    ).toEqual([
      "Paciente",
      "Fecha y hora",
      "Estado",
      "Profesional",
      "Acciones recomendadas",
    ]);
    const item = screen.getAllByRole("row")[1];
    expect(
      within(item)
        .getAllByRole("cell")
        .slice(0, 4)
        .map((cell) => cell.textContent),
    ).toEqual([
      "Paciente 1",
      expect.stringContaining("09:00"),
      "Ha llegado",
      "Dra. Ana Pérez",
    ]);
    expect(
      within(item)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Completada"]);
    expect(within(item).getByRole("link")).toHaveAttribute(
      "href",
      "/appointments/1",
    );
  });

  it("si el paciente está de baja, lleva a su día en la Agenda", () => {
    render(
      <UnclosedAppointmentsNotice
        unclosed={{ total: 1, data: [cita("1", { patientName: null })] }}
      />,
    );
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/appointments?date=2030-01-14",
    );
    expect(screen.getByText(/Paciente dado de baja/)).toBeInTheDocument();
  });
});
