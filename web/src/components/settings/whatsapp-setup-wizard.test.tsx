import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WhatsappBookingSettings, WhatsappConnection } from "@/lib/types";
import { WhatsappSetupWizard } from "./whatsapp-setup-wizard";

vi.mock("./whatsapp-booking-form", () => ({
  WhatsappBookingForm: ({ canOpen }: { canOpen: boolean }) => (
    <label>
      Saludo
      <input aria-label="Saludo" data-can-open={String(canOpen)} />
    </label>
  ),
}));
vi.mock("./whatsapp-meta-connect", () => ({
  WhatsappMetaConnect: () => <p>Conectar con Meta</p>,
}));
vi.mock("./whatsapp-meta-check", () => ({
  WhatsappMetaCheck: () => <p>Comprobación pendiente</p>,
  WhatsappMetaActivate: () => <p>Activar la cuenta vinculada</p>,
}));

const settings = {
  practitionerIds: [],
  clinicEnabled: false,
} as unknown as WhatsappBookingSettings;
const renderWizard = (connection: WhatsappConnection) =>
  render(
    <WhatsappSetupWizard
      action={vi.fn()}
      settings={settings}
      practitioners={[]}
      connection={connection}
      appointmentTypes={[]}
    />,
  );

describe("WhatsappSetupWizard", () => {
  it("explica que Meta no está conectada y conserva la configuración al navegar", () => {
    renderWizard({ status: "not_connected" });
    expect(screen.getByText("Conectar con Meta")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Configurar citas" }));
    fireEvent.change(screen.getByLabelText("Saludo"), {
      target: { value: "Hola" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Continuar a la comprobación" }),
    );
    expect(screen.getByText("Comprobación pendiente")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Volver a la configuración" }),
    );
    expect(screen.getByLabelText("Saludo")).toHaveValue("Hola");
  });

  it("cada paso dice su estado y el de la conexión se ve siempre", () => {
    renderWizard({ status: "not_connected" });
    expect(
      screen.getByRole("region", {
        name: "Estado de la conexión de WhatsApp",
      }),
    ).toHaveTextContent("Sin conectar");
    expect(
      screen.getByRole("button", { name: "1. Conexión Pendiente" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "3. Comprobar Pendiente" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Saludo")).toHaveAttribute(
      "data-can-open",
      "false",
    );
  });

  it("con la cuenta vinculada sin activar ofrece activarla, no conectarla otra vez", () => {
    renderWizard({ status: "pending" });
    expect(screen.getByText("Activar la cuenta vinculada")).toBeVisible();
    expect(screen.queryByText("Conectar con Meta")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "1. Conexión En curso" }),
    ).toBeInTheDocument();
  });

  it("conectada: enseña el número y la última comprobación, y deja abrir las reservas", () => {
    renderWizard({
      status: "ready",
      displayPhoneNumber: "+34 600 00 00 00",
      lastCheckedAt: "2026-12-19T09:30:00Z",
    });
    const status = screen.getByRole("region", {
      name: "Estado de la conexión de WhatsApp",
    });
    expect(status).toHaveTextContent("Conectado con el +34 600 00 00 00");
    expect(status).toHaveTextContent("Última comprobación: 19 dic 2026, 10:30");
    expect(screen.getByLabelText("Saludo")).toHaveAttribute(
      "data-can-open",
      "true",
    );
  });
});
