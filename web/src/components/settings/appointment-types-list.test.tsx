import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppointmentType } from "@/lib/types";
import { AppointmentTypesList } from "./appointment-types-list";
import { chooseInRowMenu } from "@/test/row-menu";

const actions = vi.hoisted(() => ({
  save: vi.fn(),
  archive: vi.fn(),
}));
vi.mock("@/lib/actions/settings", () => ({
  saveAppointmentTypeAction: actions.save,
  archiveAppointmentTypeAction: actions.archive,
}));

const practitioners = [
  { id: "ana", name: "Dra. Ana Pérez" },
  { id: "luis", name: "Dr. Luis Gómez" },
];
const types: AppointmentType[] = [
  {
    id: "t1",
    name: "Primera visita",
    durationMinutes: 40,
    practitionerIds: [],
    whatsapp: true,
  },
  {
    id: "t2",
    name: "Revisión",
    durationMinutes: 15,
    practitionerIds: ["ana"],
    whatsapp: false,
  },
];
const renderList = (list = types) =>
  render(<AppointmentTypesList types={list} practitioners={practitioners} />);
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockReset();
    action.mockResolvedValue({ success: true });
  }
});

describe("tipos de cita", () => {
  it("dice la duración, quién lo atiende y si se reserva por WhatsApp", () => {
    renderList();
    const [first, review] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent(
      "40 min · Cualquier profesional · Se reserva por WhatsApp",
    );
    expect(review).toHaveTextContent("15 min · Dra. Ana Pérez");
    expect(review).not.toHaveTextContent("WhatsApp");
  });

  it("añade uno con su nombre, duración, profesionales y WhatsApp", async () => {
    renderList();
    press("Añadir tipo de cita");
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre"), {
      target: { value: "Audiometría" },
    });
    fireEvent.change(
      within(dialog).getByLabelText("Duración por defecto (minutos)"),
      {
        target: { value: "20" },
      },
    );
    fireEvent.click(within(dialog).getByLabelText("Dr. Luis Gómez"));
    fireEvent.click(within(dialog).getByLabelText("Se reserva por WhatsApp"));
    press("Guardar");
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const [id, , formData] = actions.save.mock.lastCall!;
    expect(id).toBeNull();
    expect(Object.fromEntries(formData)).toEqual({
      name: "Audiometría",
      durationMinutes: "20",
      practitionerIds: "luis",
      whatsapp: "on",
    });
  });

  it("cambia uno con sus valores ya puestos", async () => {
    renderList();
    press("Editar: Revisión");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Nombre")).toHaveValue("Revisión");
    expect(within(dialog).getByLabelText("Dra. Ana Pérez")).toBeChecked();
    expect(
      within(dialog).getByLabelText("Se reserva por WhatsApp"),
    ).not.toBeChecked();
    press("Guardar");
    await vi.waitFor(() => expect(actions.save).toHaveBeenCalled());
    expect(actions.save.mock.lastCall![0]).toBe("t2");
  });

  it("pide confirmación antes de quitarlo", async () => {
    renderList();
    chooseInRowMenu("Primera visita", "Quitar: Primera visita");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("ni por WhatsApp");
    expect(actions.archive).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Quitar" }));
    await vi.waitFor(() => expect(actions.archive).toHaveBeenCalledWith("t1"));
  });

  it("sin ninguno lo explica", () => {
    renderList([]);
    expect(screen.getByText(/Todavía no hay ninguno/)).toBeInTheDocument();
  });
});
