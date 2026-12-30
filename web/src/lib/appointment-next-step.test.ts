import { describe, expect, it } from "vitest";
import {
  agendaViewer,
  appointmentNextStep,
  daySummary,
  otherStatusSteps,
} from "./appointment-next-step";
import type { Appointment, AppointmentStatus } from "./types";

const TODAY = "2030-01-15";
const doctor = agendaViewer("profesional", "ana");
const owner = agendaViewer("admin", "ana");
const manager = agendaViewer("admin", "laura");
const reception = agendaViewer("recepcion", "nuria");

const cita = (
  status: AppointmentStatus,
  extra: Partial<Appointment> = {},
): Appointment =>
  ({
    status,
    scheduledAt: `${TODAY}T10:00:00+01:00`,
    practitionerId: "ana",
    consultationStatus: null,
    ...extra,
  }) as Appointment;
const label = (
  a: Appointment,
  viewer: Parameters<typeof appointmentNextStep>[1],
) => appointmentNextStep(a, viewer, TODAY)?.label ?? null;

describe("el paso siguiente de una cita", () => {
  it.each([
    ["scheduled", "Iniciar consulta"],
    ["confirmed", "Iniciar consulta"],
    ["arrived", "Iniciar consulta"],
    ["in_consultation", "Iniciar consulta"],
    ["completed", null],
    ["cancelled", null],
    ["no_show", null],
  ] as const)("a quien la atiende, %s → %s", (status, expected) => {
    expect(label(cita(status), doctor)).toBe(expected);
    expect(label(cita(status), owner)).toBe(expected);
  });

  it.each([
    ["scheduled", "Marcar llegada"],
    ["confirmed", "Marcar llegada"],
    ["arrived", "Pasar a consulta"],
    ["in_consultation", "Completada"],
    ["completed", null],
    ["cancelled", null],
    ["no_show", null],
  ] as const)("a quien no la atiende, %s → %s", (status, expected) => {
    expect(label(cita(status), reception)).toBe(expected);
    expect(label(cita(status), manager)).toBe(expected);
  });

  it("con la consulta empezada o firmada, abre esa", () => {
    const draft = cita("in_consultation", { consultationStatus: "borrador" });
    expect(label(draft, doctor)).toBe("Seguir consulta");
    // El borrador es de otro: administración no lo sigue desde aquí.
    expect(label(draft, manager)).toBe("Completada");
    const signed = cita("completed", { consultationStatus: "firmada" });
    expect(label(signed, doctor)).toBe("Ver consulta");
    expect(label(signed, manager)).toBe("Ver consulta");
    expect(label(signed, reception)).toBeNull();
  });

  it("una cita de otro día no pide que el paciente llegue", () => {
    const tomorrow = { scheduledAt: "2030-01-16T10:00:00+01:00" };
    const yesterday = { scheduledAt: "2030-01-14T10:00:00+01:00" };
    for (const viewer of [doctor, reception]) {
      expect(label(cita("scheduled", tomorrow), viewer)).toBeNull();
      expect(label(cita("arrived", yesterday), viewer)).toBe("Completada");
    }
  });

  it("solo destaca a quien está esperando", () => {
    const highlight = (status: AppointmentStatus) =>
      appointmentNextStep(cita(status), doctor, TODAY)?.highlight;
    expect(highlight("scheduled")).toBe(false);
    expect(highlight("arrived")).toBe(true);
    expect(highlight("in_consultation")).toBe(false);
  });

  it("los demás estados quedan en el menú, sin repetir el del botón", () => {
    const a = cita("scheduled");
    expect(
      otherStatusSteps(a, appointmentNextStep(a, reception, TODAY), TODAY),
    ).toEqual(["in_consultation", "completed", "no_show"]);
    expect(
      otherStatusSteps(a, appointmentNextStep(a, doctor, TODAY), TODAY),
    ).toEqual(["arrived", "in_consultation", "completed", "no_show"]);
  });

  it("una cita que aún no es no ofrece estados, y una de otro día solo cerrarla", () => {
    const steps = (day: string) => {
      const a = cita("scheduled", { scheduledAt: `${day}T10:00:00+01:00` });
      return otherStatusSteps(a, appointmentNextStep(a, doctor, TODAY), TODAY);
    };
    expect(steps("2030-01-16")).toEqual([]);
    expect(steps("2030-01-14")).toEqual(["no_show"]);
  });
});

describe("resumen del día", () => {
  it("no cuenta las canceladas y dice la próxima que falta", () => {
    const at = (time: string, status: AppointmentStatus) =>
      cita(status, { scheduledAt: `${TODAY}T${time}:00+01:00` });
    const summary = daySummary(
      [
        at("12:00", "scheduled"),
        at("09:00", "completed"),
        at("11:00", "confirmed"),
        at("10:45", "cancelled"),
        // Ya pasó sin que nadie la marcara: no es la próxima.
        at("09:30", "scheduled"),
      ],
      new Date(`${TODAY}T10:00:00+01:00`),
    );
    expect(summary.total).toBe(4);
    expect(summary.done).toBe(1);
    expect(summary.next?.scheduledAt).toContain("11:00");
    expect(daySummary([]).next).toBeNull();
  });
});
