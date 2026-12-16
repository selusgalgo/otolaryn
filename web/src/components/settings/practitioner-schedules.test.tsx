import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OutsideScheduleNotice } from "@/components/appointments/outside-schedule-notice";
import type { AbsenceDetail, DaySchedule } from "@/lib/types";
import { AbsencesList } from "./absences-list";
import { PractitionerSchedulesList } from "./practitioner-schedules-list";

const actions = vi.hoisted(() => ({
  update: vi.fn(),
  reset: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/actions/settings", () => ({
  updatePractitionerScheduleAction: actions.update,
  resetPractitionerScheduleAction: actions.reset,
  createAbsenceAction: actions.create,
  deleteAbsenceAction: actions.remove,
}));

const week = (open: Record<number, [string, string][]>): DaySchedule[] =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: (open[weekday] ?? []).map(([startTime, endTime]) => ({
      startTime,
      endTime,
    })),
  }));
const morning: [string, string][] = [["09:00", "14:00"]];
const clinicDays = week({ 0: morning, 1: morning, 2: [["10:00", "13:00"]] });
const practitioners = [
  { id: "ana", name: "Dra. Ana Pérez" },
  { id: "luis", name: "Dr. Luis Gómez" },
];
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));

// jsdom no lo trae y las casillas de radix miden su tamaño con él.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockReset();
    action.mockResolvedValue({ success: true });
  }
});

describe("horario por profesional", () => {
  const renderList = () =>
    render(
      <PractitionerSchedulesList
        practitioners={practitioners}
        schedules={[
          { practitionerId: "ana", days: week({ 0: morning, 1: morning }) },
        ]}
        clinicDays={clinicDays}
      />,
    );

  it("dice quién tiene horario propio y quién sigue el de la clínica", () => {
    renderList();
    const [ana, luis] = screen.getAllByRole("listitem");
    expect(ana).toHaveTextContent("Horario propio: lunes y martes");
    expect(luis).toHaveTextContent("Sigue el horario de la clínica");
  });

  it("propone las horas de la clínica, no deja marcar un día en que no abre y guarda el del elegido", async () => {
    renderList();
    press("Cambiar el horario de Dra. Ana Pérez");
    expect(screen.getByRole("checkbox", { name: "Jueves" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Miércoles" }));
    expect(screen.getByLabelText("Miércoles, desde")).toHaveValue("10:00");
    fireEvent.click(screen.getByRole("checkbox", { name: "Lunes" }));
    press("Guardar horario");
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const [id, , formData] = actions.update.mock.lastCall!;
    expect(id).toBe("ana");
    expect(JSON.parse(formData.get("day0"))).toEqual([]);
    expect(JSON.parse(formData.get("day2"))).toEqual([
      { startTime: "10:00", endTime: "13:00" },
    ]);
  });

  it("solo quien tiene horario propio puede volver al de la clínica, y un error se queda a la vista", async () => {
    renderList();
    press("Cambiar el horario de Dr. Luis Gómez");
    expect(
      screen.queryByRole("button", { name: "Volver al horario de la clínica" }),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    actions.reset.mockResolvedValueOnce({ error: "No se pudo." });
    press("Cambiar el horario de Dra. Ana Pérez");
    press("Volver al horario de la clínica");
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo.");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Volver al horario de la clínica",
      }),
    );
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.reset).toHaveBeenLastCalledWith("ana");
  });
});

describe("vacaciones, ausencias y festivos", () => {
  const absence: AbsenceDetail = {
    id: "a1",
    practitionerId: "ana",
    startsOn: "2030-08-01",
    endsOn: "2030-08-15",
    startTime: null,
    endTime: null,
    reason: "Vacaciones",
  };
  const renderList = (absences: AbsenceDetail[]) =>
    render(
      <AbsencesList
        practitioners={practitioners}
        absences={absences}
        todayKey="2030-01-01"
      />,
    );

  it("dice quién, cuándo y por qué", () => {
    renderList([
      absence,
      {
        ...absence,
        id: "a2",
        practitionerId: null,
        endsOn: "2030-08-01",
        startTime: "12:00",
        endTime: "14:00",
        reason: null,
      },
    ]);
    const [ana, clinic] = screen.getAllByRole("listitem");
    expect(ana).toHaveTextContent("Dra. Ana Pérez");
    expect(ana).toHaveTextContent("Del 1 ago 2030 al 15 ago 2030 · Vacaciones");
    expect(clinic).toHaveTextContent("Toda la clínica");
    expect(clinic).toHaveTextContent("1 ago 2030, de 12:00 a 14:00");
  });

  it("al elegir el primer día pone el mismo como último, y las horas solo se piden si hacen falta", async () => {
    renderList([]);
    press("Añadir");
    fireEvent.change(screen.getByLabelText("Primer día"), {
      target: { value: "2030-12-24" },
    });
    expect(screen.getByLabelText("Último día")).toHaveValue("2030-12-24");
    expect(screen.queryByLabelText("Desde las")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Solo unas horas" }));
    fireEvent.change(screen.getByLabelText("Desde las"), {
      target: { value: "12:00" },
    });
    fireEvent.change(screen.getByLabelText("Hasta las"), {
      target: { value: "14:00" },
    });
    press("Guardar");
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(Object.fromEntries(actions.create.mock.lastCall![1])).toEqual({
      practitionerId: "",
      startsOn: "2030-12-24",
      endsOn: "2030-12-24",
      startTime: "12:00",
      endTime: "14:00",
      reason: "",
    });
  });

  it("pide confirmación antes de eliminar", async () => {
    renderList([absence]);
    press(/^Eliminar: Dra\. Ana Pérez/);
    expect(actions.remove).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Eliminar",
      }),
    );
    await vi.waitFor(() => expect(actions.remove).toHaveBeenCalledWith("a1"));
  });
});

describe("aviso de citas por recolocar", () => {
  it("no sale si no hay ninguna, y enlaza a cada una con su motivo", () => {
    const { container, rerender } = render(
      <OutsideScheduleNotice appointments={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <OutsideScheduleNotice
        appointments={[
          {
            id: "c1",
            scheduledAt: "2030-08-05T08:00:00.000Z",
            durationMinutes: 30,
            patientName: "Eva Ruiz",
            practitionerName: "Ana Pérez",
            practitionerHonorific: "Dra.",
            reason: "absence",
          },
          {
            id: "c2",
            scheduledAt: "2030-08-06T08:00:00.000Z",
            durationMinutes: 30,
            patientName: null,
            practitionerName: "Ana Pérez",
            practitionerHonorific: "Dra.",
            reason: "closure",
          },
        ]}
      />,
    );
    expect(screen.getByText("Hay 2 citas por recolocar")).toBeInTheDocument();
    const [item, withoutPatient] = screen.getAllByRole("listitem", {
      hidden: true,
    });
    expect(item).toHaveTextContent("10:00");
    expect(item).toHaveTextContent("Eva Ruiz — Dra. Ana Pérez está ausente");
    expect(
      screen.getByRole("link", { name: /Eva Ruiz/, hidden: true }),
    ).toHaveAttribute("href", "/appointments/c1");
    expect(withoutPatient).toHaveTextContent(
      "Paciente dado de baja — la clínica está cerrada",
    );
    expect(
      screen.getByRole("link", { name: /dado de baja/, hidden: true }),
    ).toHaveAttribute("href", "/appointments?date=2030-08-06");
  });
});
