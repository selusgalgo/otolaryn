import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppointmentDefaultsForm } from "./appointment-defaults-form";
import { appointmentDefaultsFromFormData } from "@/lib/appointment-durations";

const action = vi.fn();
const saved = () =>
  appointmentDefaultsFromFormData(action.mock.lastCall![1] as FormData);
const options = () =>
  screen
    .getAllByRole<HTMLInputElement>("radio")
    .map((radio) => Number(radio.value));
const field = () => screen.getByLabelText("Añadir duración (minutos)");
const write = (value: string) =>
  fireEvent.change(field(), { target: { value } });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

function renderForm(durationOptions = [15, 30, 45, 60]) {
  render(
    <AppointmentDefaultsForm
      action={action}
      initialDefaults={{ defaultDurationMinutes: 30, durationOptions }}
    />,
  );
}

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ success: true });
});

describe("Duraciones de las citas en Configuración", () => {
  it("añade, quita y marca la de por defecto, y lo guarda todo junto", async () => {
    renderForm();
    write("20");
    press("Añadir");
    expect(options()).toEqual([15, 20, 30, 45, 60]);
    expect(field()).toHaveValue(null);
    press("Quitar 45 min");
    fireEvent.click(screen.getByRole("radio", { name: /^20 min/ }));
    expect(action).not.toHaveBeenCalled();

    press("Guardar");
    expect(await screen.findByText("Guardado.")).toBeInTheDocument();
    expect(saved()).toEqual({
      defaultDurationMinutes: 20,
      durationOptions: [15, 20, 30, 60],
    });

    press("Quitar 60 min");
    expect(screen.queryByText("Guardado.")).not.toBeInTheDocument();
  });

  it("la de por defecto no se puede quitar hasta marcar otra", () => {
    renderForm();
    expect(
      screen.queryByRole("button", { name: "Quitar 30 min" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^15 min/ }));
    press("Quitar 30 min");
    expect(options()).toEqual([15, 45, 60]);
  });

  it("Intro añade sin guardar, y al guardar no se pierde una ya escrita", async () => {
    renderForm();
    write("20");
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(options()).toContain(20);
    expect(action).not.toHaveBeenCalled();

    write("90");
    press("Guardar");
    await screen.findByText("Guardado.");
    expect(saved().durationOptions).toEqual([15, 20, 30, 45, 60, 90]);
  });

  it.each([
    ["", /entre 5 y 480/],
    ["4", /entre 5 y 480/],
    ["481", /entre 5 y 480/],
    ["22.5", /entre 5 y 480/],
    ["45", /45 min ya está en la lista/],
  ])("no añade «%s» y dice por qué", (value, message) => {
    renderForm();
    write(value);
    press("Añadir");
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(options()).toEqual([15, 30, 45, 60]);
  });

  it("no pasa de ocho ni guarda a medias si sobra una", () => {
    renderForm([5, 10, 15, 20, 30, 40, 50, 60]);
    write("90");
    press("Guardar");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Como mucho puede haber 8 duraciones.",
    );
    expect(action).not.toHaveBeenCalled();
  });

  it("si la API lo rechaza lo dice y conserva los cambios", async () => {
    action.mockResolvedValue({ error: "Sin conexión" });
    renderForm();
    press("Quitar 45 min");
    press("Guardar");
    expect(await screen.findByRole("alert")).toHaveTextContent("Sin conexión");
    expect(options()).toEqual([15, 30, 60]);
  });
});
