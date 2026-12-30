import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WhatsappBookingSettings } from "@/lib/types";
import { WhatsappBookingForm } from "./whatsapp-booking-form";

const settings: WhatsappBookingSettings = {
  platformEnabled: true,
  clinicEnabled: false,
  askReason: true,
  horizonDays: 30,
  leadMinutes: 0,
  cancellationEnabled: true,
  cancellationNoticeHours: 24,
  practitionerIds: [],
  features: {
    welcome: "",
    receptionPhone: "",
    receptionHours: "L-V de 8 a 15",
    reschedule: false,
    notifyReception: false,
    reminderHours: 0,
    reminderTemplateName: "",
    reminderTemplateLanguage: "es_ES",
    restrictHours: false,
    hours: [{ weekday: 0, start: "09:00", end: "12:00" }],
  },
  clinicContact: {
    phone: "910 000 000",
    hours: "De lunes a viernes de 9:00 a 14:00",
  },
};
const renderForm = (canOpen = false, s = settings) =>
  render(
    <WhatsappBookingForm
      action={vi.fn().mockResolvedValue({ success: true })}
      settings={s}
      practitioners={[]}
      canOpen={canOpen}
    />,
  );

describe("configurar citas de WhatsApp", () => {
  it("va por bloques: reservas, cancelaciones y cambios, mensajes y recordatorios", () => {
    renderForm();
    for (const name of [
      "Reservas",
      "Cancelaciones y cambios",
      "Mensajes",
      "Recordatorios",
    ])
      expect(screen.getByRole("group", { name })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Guardar" })).toHaveLength(1);
  });

  it("sin conexión activa se preparan las reglas, pero no se pueden abrir las reservas", () => {
    renderForm(false);
    expect(
      screen.getByRole("checkbox", { name: "Permitir reservas por WhatsApp" }),
    ).toBeDisabled();
    expect(screen.getByLabelText("Ofrecer citas hasta (días)")).toBeEnabled();
    renderForm(true);
    expect(
      screen.getAllByRole("checkbox", {
        name: "Permitir reservas por WhatsApp",
      })[1],
    ).toBeEnabled();
  });

  it("las franjas solo se ven si su opción está marcada", () => {
    renderForm();
    const start = screen.getByLabelText("Inicio");
    expect(start).not.toBeVisible();
    expect(start).not.toBeRequired();
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Ofrecer solo unas franjas dentro de la agenda",
      }),
    );
    expect(start).toBeVisible();
    expect(start).toBeRequired();
  });

  it("los datos de la plantilla solo se piden con recordatorio", () => {
    renderForm();
    const template = screen.getByLabelText("Plantilla de Meta");
    expect(template).not.toBeVisible();
    fireEvent.change(
      screen.getByLabelText("Recordatorio al paciente (horas antes)"),
      { target: { value: "24" } },
    );
    expect(template).toBeVisible();
  });

  it("da el teléfono y el horario de la clínica, y otros solo si se marca", () => {
    renderForm();
    const messages = screen.getByRole("group", { name: "Mensajes" });
    expect(messages).toHaveTextContent("El de la clínica: 910 000 000.");
    expect(messages).toHaveTextContent(
      "El de la clínica: De lunes a viernes de 9:00 a 14:00.",
    );
    const phone = within(messages).getByLabelText("Teléfono para WhatsApp");
    expect(phone).not.toBeVisible();
    fireEvent.click(
      within(messages).getByRole("checkbox", {
        name: "Dar otro teléfono en WhatsApp",
      }),
    );
    expect(phone).toBeVisible();
    // El horario antiguo escrito a mano no se usa hasta marcarlo.
    expect(
      within(messages).getByRole("checkbox", {
        name: "Dar otro horario en WhatsApp",
      }),
    ).not.toBeChecked();
  });

  it("los enlaces a Tipos de cita y al horario llevan a su sección", () => {
    renderForm();
    expect(screen.getByRole("link", { name: "Tipos de cita" })).toHaveAttribute(
      "href",
      "/settings/appointments#appointment-types",
    );
    expect(
      screen.getByRole("link", { name: "Cambiar el horario" }),
    ).toHaveAttribute("href", "/settings/schedule#clinic-hours");
  });

  it("cada opción de sí o no es una casilla con su nombre, dentro del formulario", () => {
    const { container } = renderForm();
    const form = container.querySelector("form")!;
    const sent = () => new FormData(form);
    const box = screen.getByRole("checkbox", {
      name: "Preguntar el motivo de la consulta",
    });
    const before = sent().has("askReason");
    fireEvent.click(box);
    expect(sent().has("askReason")).toBe(!before);
    // Las demás siguen enviándose con el mismo nombre de campo.
    for (const name of [
      "clinicEnabled",
      "notifyReception",
      "cancellationEnabled",
      "reschedule",
      "restrictHours",
      "ownReceptionPhone",
      "customReceptionHours",
    ])
      expect(
        form.querySelector(`input[type=checkbox][name=${name}]`),
      ).not.toBeNull();
  });

  it("la clínica que ya tenía su propio teléfono lo conserva marcado", () => {
    renderForm(true, {
      ...settings,
      features: { ...settings.features, receptionPhone: "600 111 222" },
    });
    expect(
      screen.getByRole("checkbox", { name: "Dar otro teléfono en WhatsApp" }),
    ).toBeChecked();
    expect(screen.getByLabelText("Teléfono para WhatsApp")).toHaveValue(
      "600 111 222",
    );
  });
});
