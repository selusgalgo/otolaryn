import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClinicProfileForm } from "./clinic-profile-form";
import type { ClinicProfile } from "@/lib/types";

const action = vi.fn();

const PROFILE: ClinicProfile = {
  name: "Clínica Aurora",
  tagline: null,
  address: "Calle Mayor 1",
  phone: "954 000 000",
  taxId: "B12345674",
  email: "recepcion@aurora.test",
  website: null,
  healthRegistryNumber: null,
  logo: null,
};

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ success: true });
});

describe("Perfil de la clínica en Configuración", () => {
  it("enseña CIF, email, web y registro sanitario, y los envía al guardar", async () => {
    render(<ClinicProfileForm action={action} initialProfile={PROFILE} />);

    expect(screen.getByLabelText("CIF")).toHaveValue("B12345674");
    expect(screen.getByLabelText("Email")).toHaveValue("recepcion@aurora.test");
    fireEvent.change(screen.getByLabelText("Web"), {
      target: { value: "www.aurora.test" },
    });
    fireEvent.change(screen.getByLabelText("N.º de registro sanitario"), {
      target: { value: "NICA 12345" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Guardado.");
    const sent = action.mock.lastCall![1] as FormData;
    expect(sent.get("taxId")).toBe("B12345674");
    expect(sent.get("email")).toBe("recepcion@aurora.test");
    expect(sent.get("website")).toBe("www.aurora.test");
    expect(sent.get("healthRegistryNumber")).toBe("NICA 12345");
  });

  it("anuncia al lector de pantalla el error del servidor", async () => {
    action.mockResolvedValue({
      error: "El CIF no es válido: revisa las letras y los números",
    });
    render(<ClinicProfileForm action={action} initialProfile={PROFILE} />);

    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El CIF no es válido",
    );
  });

  it("enseña el error del teléfono en su campo y lleva allí el cursor", async () => {
    action.mockResolvedValue({
      error: "El teléfono está incompleto: revisa las cifras",
    });
    render(<ClinicProfileForm action={action} initialProfile={PROFILE} />);

    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El teléfono está incompleto",
    );
    const phone = screen.getByLabelText("Teléfono");
    expect(phone).toHaveAccessibleDescription(/incompleto/);
    await waitFor(() => expect(phone).toHaveFocus());
  });
});
