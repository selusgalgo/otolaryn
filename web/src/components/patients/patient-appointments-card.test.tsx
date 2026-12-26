import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// El diálogo real necesita el router y las acciones del servidor; aquí basta
// con saber para quién se abre.
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: ({
    patient,
  }: {
    patient?: { id: string; name: string };
  }) => (
    <button type="button" data-patient-id={patient?.id}>
      Nueva cita
    </button>
  ),
}));

import {
  PatientAppointmentsCard,
  PatientNextAppointmentCard,
} from "./patient-appointments-card";
import { nextAppointment } from "@/lib/patient-appointments";
import type { Appointment, AppointmentStatus, Paginated } from "@/lib/types";

function appt(
  id: string,
  scheduledAt: string,
  status: AppointmentStatus = "scheduled",
): Appointment {
  return {
    id,
    tenantId: "t",
    patientId: "p1",
    practitionerId: "u1",
    practitionerName: "Ana Pérez",
    practitionerHonorific: "Dra.",
    patientName: "Carmen Domínguez",
    scheduledAt,
    durationMinutes: 30,
    status,
    notes: null,
    outOfHoursUrgent: false,
    appointmentTypeId: null,
    createdAt: scheduledAt,
  };
}

function page(
  data: Appointment[],
  total = data.length,
): Paginated<Appointment> {
  return { data, total, page: 1, pageSize: 10 };
}

describe("nextAppointment", () => {
  it("salta las canceladas y los no presentados", () => {
    const list = [
      appt("a", "2031-01-01T09:00:00Z", "cancelled"),
      appt("b", "2031-01-02T09:00:00Z", "no_show"),
      appt("c", "2031-01-03T09:00:00Z", "confirmed"),
    ];
    expect(nextAppointment(list)?.id).toBe("c");
    expect(nextAppointment([])).toBeNull();
    expect(nextAppointment(null)).toBeNull();
  });
});

describe("PatientAppointmentsCard", () => {
  it("separa próximas y pasadas, y «Nueva cita» va con el paciente elegido", () => {
    render(
      <PatientAppointmentsCard
        patient={{ id: "p1", name: "Carmen Domínguez" }}
        upcoming={page([appt("up", "2031-01-03T09:00:00Z")])}
        past={page([
          appt("old2", "2026-11-02T09:00:00Z", "completed"),
          appt("old1", "2026-10-01T09:00:00Z", "no_show"),
        ])}
        onlyOwn={false}
      />,
    );
    const proximas = screen.getByRole("region", { name: "Próximas" });
    const pasadas = screen.getByRole("region", { name: "Pasadas" });
    expect(within(proximas).getAllByRole("listitem")).toHaveLength(1);
    expect(within(proximas).getByText("Programada")).toBeTruthy();
    // Pasadas en el orden recibido (la API las da de la más reciente a la
    // más antigua), cada una con su estado.
    const rows = within(pasadas).getAllByRole("listitem");
    expect(rows.map((r) => r.querySelector("a")?.getAttribute("href"))).toEqual(
      ["/appointments/old2", "/appointments/old1"],
    );
    expect(within(pasadas).getByText("Completada")).toBeTruthy();
    expect(within(pasadas).getByText("No presentado")).toBeTruthy();
    expect(within(proximas).getByText(/Dra\. Ana Pérez · 30 min/)).toBeTruthy();

    const nueva = screen.getByRole("button", { name: "Nueva cita" });
    expect(nueva.getAttribute("data-patient-id")).toBe("p1");
    expect(screen.queryByText(/Solo se muestran tus citas/)).toBeNull();
  });

  it("la terminada antes de su hora sale en las pasadas, la primera", () => {
    render(
      <PatientAppointmentsCard
        patient={{ id: "p1", name: "Carmen Domínguez" }}
        upcoming={page([
          appt("done", "2031-01-01T09:00:00Z", "completed"),
          appt("up", "2031-01-03T09:00:00Z"),
          appt("off", "2031-01-04T09:00:00Z", "cancelled"),
        ])}
        past={page([appt("old", "2026-10-01T09:00:00Z", "completed")], 25)}
        onlyOwn={false}
      />,
    );
    const hrefs = (name: string) =>
      within(screen.getByRole("region", { name }))
        .getAllByRole("listitem")
        .map((r) => r.querySelector("a")?.getAttribute("href"));
    expect(hrefs("Próximas")).toEqual([
      "/appointments/up",
      "/appointments/off",
    ]);
    expect(hrefs("Pasadas")).toEqual([
      "/appointments/done",
      "/appointments/old",
    ]);
    expect(
      screen.getByText("Se muestran 2 de 26: las más recientes."),
    ).toBeTruthy();
  });

  it("vacías, y avisa de que un profesional solo ve sus citas", () => {
    render(
      <PatientAppointmentsCard
        patient={{ id: "p1", name: "Carmen Domínguez" }}
        upcoming={page([])}
        past={page([appt("x", "2026-10-01T09:00:00Z", "completed")], 25)}
        onlyOwn
      />,
    );
    expect(screen.getByText("Sin citas próximas.")).toBeTruthy();
    expect(
      screen.getByText("Se muestran 1 de 25: las más recientes."),
    ).toBeTruthy();
    expect(
      screen.getByText("Solo se muestran tus citas con este paciente."),
    ).toBeTruthy();
  });
});

describe("PatientNextAppointmentCard", () => {
  it("enseña la primera pendiente o que no hay ninguna", () => {
    const { rerender } = render(
      <PatientNextAppointmentCard
        upcoming={page([
          appt("c1", "2031-01-01T09:00:00Z", "cancelled"),
          appt("n1", "2031-01-02T09:00:00Z", "confirmed"),
        ])}
      />,
    );
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "/appointments/n1",
    );
    expect(screen.getByText("Confirmada")).toBeTruthy();

    rerender(
      <PatientNextAppointmentCard
        upcoming={page([appt("c1", "2031-01-01T09:00:00Z", "cancelled")])}
      />,
    );
    expect(screen.getByText("Sin citas próximas.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
