import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OutsideScheduleNotice } from "@/components/appointments/outside-schedule-notice";
import type { AbsenceDetail, DaySchedule } from "@/lib/types";
import { AbsencesList } from "./absences-list";
import { OutsideClinicHoursNotice } from "./outside-clinic-hours-notice";
import { PractitionerSchedulesList } from "./practitioner-schedules-list";
import { chooseInRowMenu } from "@/test/row-menu";

const actions = vi.hoisted(() => ({
  update: vi.fn(),
  reset: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  createPeriod: vi.fn(),
  updatePeriod: vi.fn(),
  deletePeriod: vi.fn(),
}));
vi.mock("@/lib/actions/settings", () => ({
  updatePractitionerScheduleAction: actions.update,
  resetPractitionerScheduleAction: actions.reset,
  createAbsenceAction: actions.create,
  deleteAbsenceAction: actions.remove,
  createSchedulePeriodAction: actions.createPeriod,
  updateSchedulePeriodAction: actions.updatePeriod,
  deleteSchedulePeriodAction: actions.deletePeriod,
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
    expect(ana).toHaveTextContent(
      "Horario propio: lunes y martes, de 09:00 a 14:00",
    );
    expect(luis).toHaveTextContent("Sigue el horario de la clínica");
  });

  it("propone las horas de la clínica, no deja marcar un día en que no abre y guarda el del elegido", async () => {
    renderList();
    press("Editar el horario de Dra. Ana Pérez");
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

  // Antes le dejaba una copia fija y ya no ganaba las horas que la clínica
  // añadiera después.
  it("copia el horario del primer día a los demás marcados, sin abrir los que no lo están", async () => {
    renderList();
    press("Editar el horario de Dra. Ana Pérez");
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Lunes, hasta"), {
      target: { value: "12:00" },
    });
    // Uno solo, en el primer día marcado.
    press("Copiar a los demás días marcados");
    expect(within(dialog).getByLabelText("Martes, hasta")).toHaveValue("12:00");
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Copiado: martes.",
    );
    press("Guardar horario");
    await vi.waitFor(() => expect(actions.update).toHaveBeenCalled());
    const data = actions.update.mock.calls[0][2] as FormData;
    const copied = JSON.stringify([{ startTime: "09:00", endTime: "12:00" }]);
    expect([0, 1, 2, 3].map((day) => data.get(`day${day}`))).toEqual([
      copied,
      copied,
      "[]",
      "[]",
    ]);
  });

  it("guardar sin cambiar nada no deja de seguir el horario de la clínica", async () => {
    renderList();
    press("Editar el horario de Dr. Luis Gómez");
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Ahora sigue el horario de la clínica. Si cambias algo, tendrá el suyo propio",
    );
    press("Guardar horario");
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.update).not.toHaveBeenCalled();

    // Con un cambio sí se guarda, y quien ya tenía el suyo lo guarda siempre.
    press("Editar el horario de Dr. Luis Gómez");
    fireEvent.click(screen.getByRole("checkbox", { name: "Martes" }));
    press("Guardar horario");
    await vi.waitFor(() =>
      expect(actions.update.mock.lastCall?.[0]).toBe("luis"),
    );
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    press("Editar el horario de Dra. Ana Pérez");
    press("Guardar horario");
    await vi.waitFor(() =>
      expect(actions.update.mock.lastCall?.[0]).toBe("ana"),
    );
  });

  it("al recortar el horario de la clínica dice a quién le quedan horas fuera y cuáles", () => {
    const shorter = week({ 0: [["10:00", "14:00"]], 1: morning });
    const schedules = [
      { practitionerId: "ana", days: week({ 0: morning, 1: morning }) },
    ];
    const notice = (days: DaySchedule[]) => (
      <>
        <OutsideClinicHoursNotice
          practitioners={practitioners}
          schedules={schedules}
          periods={[]}
          clinicDays={days}
        />
        <PractitionerSchedulesList
          practitioners={practitioners}
          schedules={schedules}
          clinicDays={days}
        />
      </>
    );
    const { rerender } = render(notice(clinicDays));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.queryByText(/la clínica no abre/)).not.toBeInTheDocument();

    rerender(notice(shorter));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Dra. Ana Pérez tiene horas propias fuera de este horario. A esas horas no se le puede dar cita.",
    );
    const [ana, luis] = screen.getAllByRole("listitem");
    expect(ana).toHaveTextContent(
      "Sin citas porque la clínica no abre: lunes, de 09:00 a 10:00.",
    );
    expect(luis).not.toHaveTextContent("Sin citas");
  });

  it("solo quien tiene horario propio puede volver al de la clínica, y un error se queda a la vista", async () => {
    renderList();
    press("Editar el horario de Dr. Luis Gómez");
    expect(
      screen.queryByRole("button", { name: "Volver al horario de la clínica" }),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    actions.reset.mockResolvedValueOnce({ error: "No se pudo." });
    press("Editar el horario de Dra. Ana Pérez");
    press("Volver al horario de la clínica: Dra. Ana Pérez");
    // Antes de borrar su horario propio, lo pregunta.
    expect(actions.reset).not.toHaveBeenCalled();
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

describe("turnos por fechas", () => {
  const period = {
    id: "p1",
    practitionerId: "ana",
    startsOn: "2030-02-01",
    endsOn: "2030-02-28",
    days: week({ 2: [["10:00", "13:00"]] }),
  };
  const renderList = () =>
    render(
      <PractitionerSchedulesList
        practitioners={practitioners}
        schedules={[]}
        periods={[period]}
        clinicDays={clinicDays}
        todayKey="2030-01-10"
      />,
    );

  it("enseña los turnos de cada uno con sus fechas y días", () => {
    renderList();
    const list = screen.getByRole("list", {
      name: "Turnos por fechas de Dra. Ana Pérez",
    });
    expect(list).toHaveTextContent(/Del 1 feb 2030 al 28 feb 2030/);
    expect(list).toHaveTextContent("miércoles, de 10:00 a 13:00");
    expect(
      screen.queryByRole("list", {
        name: "Turnos por fechas de Dr. Luis Gómez",
      }),
    ).not.toBeInTheDocument();
  });

  it("añade un turno nuevo a quien se elige, con sus fechas y su semana", async () => {
    renderList();
    press("Añadir turno por fechas a Dr. Luis Gómez");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Nuevo turno de Dr. Luis Gómez");
    fireEvent.change(within(dialog).getByLabelText("Primer día*"), {
      target: { value: "2030-03-01" },
    });
    fireEvent.change(within(dialog).getByLabelText("Último día*"), {
      target: { value: "2030-03-31" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Martes" }));
    press("Guardar turno");
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const [id, , formData] = actions.createPeriod.mock.lastCall!;
    expect(id).toBe("luis");
    expect(formData.get("startsOn")).toBe("2030-03-01");
    expect(formData.get("endsOn")).toBe("2030-03-31");
    // Parte del horario de la clínica: se ha quitado el martes.
    expect(JSON.parse(formData.get("day0"))).toEqual([
      { startTime: "09:00", endTime: "14:00" },
    ]);
    expect(JSON.parse(formData.get("day1"))).toEqual([]);
  });

  it("si no se puede guardar el turno, lo anuncia y deja el diálogo abierto", async () => {
    actions.createPeriod.mockResolvedValueOnce({
      error: "Ya tiene otro turno por fechas que coincide con esos días",
    });
    renderList();
    press("Añadir turno por fechas a Dr. Luis Gómez");
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Primer día*"), {
      target: { value: "2030-03-01" },
    });
    fireEvent.change(within(dialog).getByLabelText("Último día*"), {
      target: { value: "2030-03-31" },
    });
    press("Guardar turno");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ya tiene otro turno por fechas que coincide con esos días",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("con cambios sin guardar, cerrar el turno pregunta antes de perderlos", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderList();
    press("Añadir turno por fechas a Dr. Luis Gómez");
    fireEvent.click(screen.getByRole("checkbox", { name: "Martes" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(confirm).toHaveBeenCalled();
    await Promise.resolve();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    confirm.mockReturnValue(true);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.createPeriod).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("cambia y quita un turno que ya existe", async () => {
    renderList();
    press(/Editar el turno de Dra. Ana Pérez/);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Primer día*")).toHaveValue(
      "2030-02-01",
    );
    expect(screen.getByLabelText("Miércoles, desde")).toHaveValue("10:00");
    press("Guardar turno");
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.updatePeriod.mock.lastCall![0]).toBe("p1");

    actions.deletePeriod.mockResolvedValueOnce({ error: "No se pudo." });
    press(/Editar el turno de Dra. Ana Pérez/);
    press("Quitar este turno de Dra. Ana Pérez");
    // Quitarlo pide confirmación; hasta entonces no se toca.
    expect(screen.getByText("¿Quitar este turno por fechas?")).toBeVisible();
    expect(actions.deletePeriod).not.toHaveBeenCalled();
    press("Quitar");
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo.");
    fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.deletePeriod).toHaveBeenLastCalledWith("p1");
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

  it("en la página de un usuario no pregunta quién y guarda la suya", async () => {
    render(
      <AbsencesList
        practitioners={[practitioners[0]]}
        absences={[]}
        todayKey="2030-01-01"
        fixedPractitioner={practitioners[0]}
      />,
    );
    press("Añadir ausencia");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Vacaciones o ausencia de Dra. Ana Pérez");
    expect(within(dialog).queryByLabelText("Quién")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Primer día"), {
      target: { value: "2030-02-03" },
    });
    press("Guardar");
    await vi.waitFor(() => expect(actions.create).toHaveBeenCalled());
    const [, formData] = actions.create.mock.lastCall!;
    expect(formData.get("practitionerId")).toBe("ana");
  });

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
    press("Añadir ausencia");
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
    chooseInRowMenu(
      /^Más acciones: Dra\. Ana Pérez/,
      /^Eliminar: Dra\. Ana Pérez/,
    );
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
            status: "confirmed",
            patientName: "Eva Ruiz",
            practitionerId: "ana",
            practitionerName: "Ana Pérez",
            practitionerHonorific: "Dra.",
            reason: "absence",
          },
          {
            id: "c2",
            scheduledAt: "2030-08-06T08:00:00.000Z",
            durationMinutes: 30,
            status: "confirmed",
            patientName: null,
            practitionerId: "ana",
            practitionerName: "Ana Pérez",
            practitionerHonorific: "Dra.",
            reason: "closure",
          },
        ]}
      />,
    );
    expect(screen.getByText("Hay 2 citas por recolocar")).toBeInTheDocument();
    const [, item, withoutPatient] = screen.getAllByRole("row", {
      hidden: true,
    });
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell", { hidden: true })
        .map((cell) => cell.textContent);
    expect(cells(item)).toEqual([
      "Eva Ruiz",
      expect.stringContaining("10:00"),
      "ConfirmadaProfesional ausente",
      "Dra. Ana Pérez",
      "Cambiar horaCancelar cita",
    ]);
    expect(
      screen.getByRole("link", { name: "Eva Ruiz", hidden: true }),
    ).toHaveAttribute("href", "/appointments/c1");
    // De baja: la cita no se puede mover, solo cancelar.
    expect(cells(withoutPatient)).toEqual([
      "Paciente dado de baja",
      expect.stringContaining("10:00"),
      "ConfirmadaClínica cerrada",
      "Dra. Ana Pérez",
      "Cancelar cita",
    ]);
    expect(
      screen.getByRole("link", { name: /dado de baja/, hidden: true }),
    ).toHaveAttribute("href", "/appointments?date=2030-08-06");
  });

  it("en la página de un profesional solo cuenta las suyas", () => {
    const appointment = {
      scheduledAt: "2030-08-05T08:00:00.000Z",
      durationMinutes: 30,
      status: "scheduled" as const,
      patientName: "Eva Ruiz",
      practitionerName: "Ana Pérez",
      practitionerHonorific: "Dra." as const,
      reason: "absence" as const,
    };
    const { container, rerender } = render(
      <OutsideScheduleNotice
        practitionerId="luis"
        appointments={[{ ...appointment, id: "c1", practitionerId: "ana" }]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <OutsideScheduleNotice
        practitionerId="ana"
        appointments={[
          { ...appointment, id: "c1", practitionerId: "ana" },
          { ...appointment, id: "c2", practitionerId: "luis" },
        ]}
      />,
    );
    expect(screen.getByText("Hay 1 cita por recolocar")).toBeInTheDocument();
  });
});
