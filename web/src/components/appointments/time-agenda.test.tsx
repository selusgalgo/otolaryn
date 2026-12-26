import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgendaTimeGrid } from "./agenda-time-grid";
import { TimeAgenda } from "./time-agenda";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, Schedule } from "@/lib/types";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: () => <button type="button">Nueva cita</button>,
}));

// Martes 15 de enero de 2030. La clínica abre de lunes a viernes de 9 a 14; Ana
// solo los martes de 10 a 12. El miércoles 16 es festivo.
const week = (open: Record<number, [string, string]>) =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: open[weekday]
      ? [{ startTime: open[weekday][0], endTime: open[weekday][1] }]
      : [],
  }));
const morning: [string, string] = ["09:00", "14:00"];
const schedule: Schedule = {
  days: week({ 0: morning, 1: morning, 2: morning, 3: morning, 4: morning }),
  practitioners: [
    { practitionerId: "ana", days: week({ 1: ["10:00", "12:00"] }) },
  ],
  absences: [
    {
      practitionerId: null,
      startsOn: "2030-01-16",
      endsOn: "2030-01-16",
      startTime: null,
      endTime: null,
      holiday: "Fiesta local",
    },
  ],
};
const practitioners: PractitionerOption[] = [
  { id: "ana", label: "Dra. Ana Pérez", firstName: "Ana", lastName: "Pérez" },
  { id: "luis", label: "Dr. Luis Gil", firstName: "Luis", lastName: "Gil" },
];

function cita(
  id: string,
  practitionerId: string | null,
  at: string,
  overrides: Partial<Appointment> = {},
): Appointment {
  return {
    id,
    tenantId: "t",
    patientId: `p${id}`,
    practitionerId,
    practitionerName: null,
    practitionerHonorific: null,
    patientName: `Paciente ${id}`,
    scheduledAt: `${at}:00+01:00`,
    durationMinutes: 30,
    status: "scheduled",
    notes: null,
    outOfHoursUrgent: false,
    appointmentTypeId: null,
    createdAt: "2030-01-01T00:00:00Z",
    ...overrides,
  };
}

const column = (name: RegExp) => screen.getByRole("region", { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-01-15T08:00:00+01:00"));
  push.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("Agenda por horas", () => {
  it("un día: una columna por profesional, con sus citas que llevan al detalle", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-15"]}
        columns={practitioners.map((p) => ({ id: p.id, label: p.label }))}
        appointments={[
          cita("1", "ana", "2030-01-15T10:00", {
            appointmentTypeName: "Revisión",
          }),
          cita("2", "luis", "2030-01-15T09:30", { status: "arrived" }),
          cita("3", "luis", "2030-01-15T11:00", { status: "cancelled" }),
        ]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    const ana = column(/^Dra\. Ana Pérez, martes, 15 de enero/);
    const luis = column(/^Dr\. Luis Gil/);
    expect(
      within(ana).getByRole("link", {
        name: "10:00–10:30, Paciente 1, Programada, Revisión",
      }),
    ).toHaveAttribute("href", "/appointments/1");
    expect(within(luis).getAllByRole("link")).toHaveLength(1);
    expect(
      within(luis).getByRole("link", {
        name: /09:30–10:00, Paciente 2, Ha llegado/,
      }),
    ).toBeInTheDocument();
    // La cancelada no ocupa su hueco.
    expect(screen.queryByText("Paciente 3")).not.toBeInTheDocument();
  });

  it("las citas de quien ya no pasa consulta salen en «Otros»", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-15"]}
        columns={[{ id: "ana", label: "Dra. Ana Pérez" }]}
        appointments={[cita("9", "antiguo", "2030-01-15T12:00")]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    expect(
      within(column(/^Otros/)).getByRole("link", { name: /Paciente 9/ }),
    ).toBeInTheDocument();
  });

  it("un festivo lo dice en la columna", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-16"]}
        columns={[{ id: "luis", label: "Dr. Luis Gil" }]}
        appointments={[]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    expect(column(/^Dr\. Luis Gil/)).toHaveTextContent("Festivo: Fiesta local");
  });

  it("la semana deja fuera los días que nadie atiende y lleva al día al pulsarlo", () => {
    render(
      <TimeAgenda
        view="week"
        activeKey="2030-01-15"
        appointments={[cita("1", "luis", "2030-01-17T09:00")]}
        schedule={schedule}
        practitioners={practitioners}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Del 14 al 18 de enero de 2030" }),
    ).toBeInTheDocument();
    const days = screen
      .getAllByRole("link")
      .filter((l) => l.getAttribute("href")?.includes("view=day"))
      .map((l) => l.textContent);
    // De lunes a viernes; el sábado y el domingo no abre nadie. El miércoles
    // es festivo, pero sale: es un día de la semana que se trabaja.
    expect(days).toEqual(["lun 14", "mar 15", "mié 16", "jue 17", "vie 18"]);
    // Dos columnas por día: Ana y Luis.
    expect(
      screen.getAllByRole("region", { name: /^Dra\. Ana Pérez/ }),
    ).toHaveLength(5);
    expect(
      screen.getByRole("link", { name: "Semana siguiente" }),
    ).toHaveAttribute("href", "/appointments?date=2030-01-22&view=week");
  });

  // El nombre se partía a media línea en las citas de media hora.
  it("una cita de media hora enseña líneas enteras, sin margen que las corte", () => {
    render(
      <AgendaTimeGrid
        days={["2030-01-15"]}
        columns={[{ id: "luis", label: "Dr. Luis Gil" }]}
        appointments={[cita("1", "luis", "2030-01-15T09:00")]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    const link = screen.getByRole("link", { name: /Paciente 1/ });
    expect(link).not.toHaveClass("py-1");
    expect(link.firstElementChild).toHaveClass("line-clamp-2");
    expect(link.firstElementChild).toHaveTextContent("09:00 Paciente 1");
  });

  // Con 7rem por columna, dos profesionales por cinco días no cabían a 1440 px
  // y el viernes salía cortado.
  it("la semana de dos profesionales cabe en un portátil", () => {
    const { container } = render(
      <AgendaTimeGrid
        days={[
          "2030-01-14",
          "2030-01-15",
          "2030-01-16",
          "2030-01-17",
          "2030-01-18",
        ]}
        columns={practitioners.map((p) => ({ id: p.id, label: p.label }))}
        appointments={[]}
        schedule={schedule}
        todayKey="2030-01-15"
      />,
    );
    const columns = container.querySelector<HTMLElement>(
      "[style*='grid-template-columns']",
    )!.style.gridTemplateColumns;
    const [, hours, count, min] =
      /^([\d.]+)rem repeat\((\d+), minmax\(([\d.]+)rem, 1fr\)\)$/.exec(
        columns,
      )!;
    expect(Number(count)).toBe(10);
    // 1280 px de pantalla menos la barra lateral (240) y los márgenes (32).
    expect((Number(hours) + 10 * Number(min)) * 16).toBeLessThanOrEqual(
      1280 - 240 - 32,
    );
  });

  it("con un profesional filtrado solo sale su columna, y el filtro cambia la URL", () => {
    render(
      <TimeAgenda
        view="day"
        activeKey="2030-01-15"
        appointments={[]}
        schedule={schedule}
        practitioners={practitioners}
        practitionerId="ana"
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(column(/^Dra\. Ana Pérez/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Profesional"), {
      target: { value: "" },
    });
    expect(push).toHaveBeenCalledWith("/appointments?date=2030-01-15&view=day");
  });

  it("con un solo profesional no hay filtro", () => {
    render(
      <TimeAgenda
        view="day"
        activeKey="2030-01-15"
        appointments={[]}
        schedule={schedule}
        practitioners={[practitioners[0]]}
        ownLabel="—"
        todayKey="2030-01-15"
      />,
    );
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(screen.queryByLabelText("Profesional")).not.toBeInTheDocument();
  });

  it("un profesional ve solo su propia columna", () => {
    render(
      <TimeAgenda
        view="day"
        activeKey="2030-01-15"
        appointments={[cita("1", "ana", "2030-01-15T10:00")]}
        schedule={schedule}
        practitioners={null}
        ownLabel="Dra. Ana Pérez"
        todayKey="2030-01-15"
      />,
    );
    expect(screen.queryByLabelText("Profesional")).not.toBeInTheDocument();
    expect(
      within(column(/^Dra\. Ana Pérez/)).getByRole("link", {
        name: /Paciente 1/,
      }),
    ).toBeInTheDocument();
  });
});
