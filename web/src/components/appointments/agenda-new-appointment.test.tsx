import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AgendaNewAppointment } from "./agenda-new-appointment";

const url = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(url.search),
}));
vi.mock("@/components/appointments/new-appointment-dialog", () => ({
  NewAppointmentDialog: (props: { defaultDate?: string }) => (
    <button type="button" data-date={props.defaultDate}>
      Nueva cita
    </button>
  ),
}));

beforeEach(() => {
  url.search = "";
});

const button = () => screen.getByRole("button", { name: "Nueva cita" });

// Revisión de UX (bloque C1): en la vista Mes no había botón «Nueva cita»; en
// Día y Semana sí. Ahora es el mismo, en la cabecera de la Agenda.
describe("«Nueva cita» en la cabecera de la Agenda", () => {
  it("sin día en la dirección abre en hoy", () => {
    render(<AgendaNewAppointment todayKey="2030-01-15" />);
    expect(button()).toHaveAttribute("data-date", "2030-01-15");
  });

  it("abre en el día que se está mirando, en cualquier vista", () => {
    url.search = "date=2030-01-22&view=month";
    render(<AgendaNewAppointment todayKey="2030-01-15" />);
    expect(button()).toHaveAttribute("data-date", "2030-01-22");
  });

  it("si el día que se mira ya ha pasado, abre en hoy", () => {
    url.search = "date=2030-01-03&view=week";
    render(<AgendaNewAppointment todayKey="2030-01-15" />);
    expect(button()).toHaveAttribute("data-date", "2030-01-15");
  });
});
