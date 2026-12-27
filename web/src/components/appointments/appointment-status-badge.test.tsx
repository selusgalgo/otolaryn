import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AppointmentStatusBadge,
  appointmentBlockClass,
} from "./appointment-status-badge";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
} from "@/lib/appointment-status";

describe("estado de la cita", () => {
  it("siempre dice el estado con texto, y cada uno tiene su punto", () => {
    const dots = APPOINTMENT_STATUSES.map((status) => {
      const { container, unmount } = render(
        <AppointmentStatusBadge status={status} />,
      );
      expect(container).toHaveTextContent(APPOINTMENT_STATUS_LABELS[status]);
      const dot = container.querySelector("[aria-hidden]")!.className;
      unmount();
      return dot;
    });
    // «En consulta» y «Completada» eran dos verdes casi iguales.
    expect(new Set(dots).size).toBe(APPOINTMENT_STATUSES.length);
  });

  it("en la Agenda por horas también se distinguen todos", () => {
    const blocks = APPOINTMENT_STATUSES.map(appointmentBlockClass);
    expect(new Set(blocks).size).toBe(APPOINTMENT_STATUSES.length);
  });

  it("solo llevan fondo quien espera y quien está dentro", () => {
    const soft = APPOINTMENT_STATUSES.filter(
      (status) => !appointmentBlockClass(status).includes("bg-card"),
    );
    expect(soft).toEqual(["arrived", "in_consultation"]);
  });
});
