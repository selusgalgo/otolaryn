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

  it("en Configuración el logotipo va en su columna: después de los datos y antes de Guardar", () => {
    render(<ClinicProfileForm action={action} initialProfile={PROFILE} />);
    const logo = screen.getByLabelText("Logotipo");
    const registry = screen.getByLabelText("N.º de registro sanitario");
    const column = logo.closest("[data-slot=logo-column]");
    expect(column).not.toBeNull();
    expect(column).not.toContainElement(registry);
    // A la vista queda arriba a la derecha, pero se lee y se recorre con el
    // teclado después de los datos (y va debajo de ellos en el móvil).
    const follows = (first: Element, second: Element) =>
      Boolean(
        first.compareDocumentPosition(second) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    expect(follows(registry, logo)).toBe(true);
    expect(follows(logo, screen.getByRole("button", { name: "Guardar" }))).toBe(
      true,
    );
  });

  it("en el asistente sigue en una columna, plegado con los demás datos opcionales", () => {
    render(
      <ClinicProfileForm
        action={action}
        initialProfile={PROFILE}
        renderFooter={() => <button type="submit">Continuar</button>}
      />,
    );
    const logo = screen.getByLabelText("Logotipo");
    expect(logo.closest("[data-slot=logo-column]")).toBeNull();
    expect(logo.closest("details")).not.toBeNull();
  });

  describe("el logotipo", () => {
    // Un PNG de 1 × 1, como el que guarda la clínica.
    const STORED =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    const withLogo = { ...PROFILE, logo: STORED };
    // La zona de arrastre, por su campo: su texto cambia al elegir un archivo.
    const dropArea = () =>
      screen.getByLabelText("Logotipo").closest<HTMLElement>("[role=button]")!;
    const change = () =>
      screen.queryByRole("button", { name: "Cambiar el logotipo" });

    it("sin imagen, se ofrece la zona de arrastre y no hay nada que cambiar", () => {
      render(<ClinicProfileForm action={action} initialProfile={PROFILE} />);
      expect(dropArea()).toBeVisible();
      expect(change()).toBeNull();
      expect(screen.queryByRole("img")).toBeNull();
    });

    it("con una imagen ya subida, se ve con «Cambiar» y «Quitar», y sin zona de arrastre", () => {
      render(<ClinicProfileForm action={action} initialProfile={withLogo} />);
      expect(
        screen.getByRole("img", { name: "Logo de la clínica" }),
      ).toHaveAttribute("src", STORED);
      expect(change()).toBeVisible();
      expect(
        screen.getByRole("button", { name: "Quitar el logotipo" }),
      ).toBeVisible();
      expect(dropArea()).not.toBeVisible();
      // Sin tocar nada no hay nada pendiente de guardar.
      expect(screen.queryByText(/Sin guardar todavía/)).toBeNull();
    });

    it("«Cambiar» pesa más que «Quitar»: una lleva borde y la otra va sin él y en rojo", () => {
      render(<ClinicProfileForm action={action} initialProfile={withLogo} />);
      const remove = screen.getByRole("button", { name: "Quitar el logotipo" });
      expect(change()).toHaveAttribute("data-variant", "outline");
      expect(remove).toHaveAttribute("data-variant", "ghost");
      expect(remove).toHaveClass("text-destructive");
      // La habitual va primero.
      expect(
        change()!.compareDocumentPosition(remove) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("cambiarlo o quitarlo avisa de que no se aplica hasta guardar, y al guardar el aviso se va", async () => {
      action.mockResolvedValue({ success: true });
      render(<ClinicProfileForm action={action} initialProfile={withLogo} />);
      fireEvent.click(
        screen.getByRole("button", { name: "Quitar el logotipo" }),
      );
      expect(screen.getByText(/Sin guardar todavía/)).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(screen.queryByText(/Sin guardar todavía/)).toBeNull(),
      );
    });

    it("elegir uno y quitarlo, sin haber tenido ninguno, deja todo como estaba", async () => {
      render(<ClinicProfileForm action={action} initialProfile={PROFILE} />);
      fireEvent.change(screen.getByLabelText("Logotipo"), {
        target: {
          files: [new File(["logo"], "logo.png", { type: "image/png" })],
        },
      });
      await waitFor(() => expect(change()).not.toBeNull());
      expect(screen.getByText(/Sin guardar todavía/)).toBeVisible();
      fireEvent.click(
        screen.getByRole("button", { name: "Quitar el logotipo" }),
      );
      expect(screen.queryByText(/Sin guardar todavía/)).toBeNull();
    });

    it("«Cambiar» abre el mismo campo de archivo, y la imagen nueva sustituye a la anterior", async () => {
      render(<ClinicProfileForm action={action} initialProfile={withLogo} />);
      const input = screen.getByLabelText("Logotipo") as HTMLInputElement;
      const open = vi.spyOn(input, "click").mockImplementation(() => {});
      fireEvent.click(change()!);
      expect(open).toHaveBeenCalledOnce();

      const file = new File(["nuevo"], "nuevo.png", { type: "image/png" });
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() =>
        expect(screen.getByRole("img")).not.toHaveAttribute("src", STORED),
      );
      // Sigue sin zona de arrastre y el archivo viaja con el formulario.
      expect(dropArea()).not.toBeVisible();
      expect(input.files?.[0].name).toBe("nuevo.png");
      expect(input.form).not.toBeNull();
    });

    it("al quitarla vuelve la zona de arrastre, con el foco en ella", async () => {
      render(<ClinicProfileForm action={action} initialProfile={withLogo} />);
      fireEvent.click(
        screen.getByRole("button", { name: "Quitar el logotipo" }),
      );
      expect(screen.queryByRole("img")).toBeNull();
      expect(change()).toBeNull();
      expect(dropArea()).toBeVisible();
      await waitFor(() => expect(dropArea()).toHaveFocus());
    });

    it("al subir la primera, el foco pasa a «Cambiar»", async () => {
      render(<ClinicProfileForm action={action} initialProfile={PROFILE} />);
      fireEvent.change(screen.getByLabelText("Logotipo"), {
        target: {
          files: [new File(["logo"], "logo.png", { type: "image/png" })],
        },
      });
      await waitFor(() => expect(change()).toHaveFocus());
      expect(dropArea()).not.toBeVisible();
    });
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
