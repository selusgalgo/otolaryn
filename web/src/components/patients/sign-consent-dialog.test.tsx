import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PatientConsentsView } from "@/lib/types";
import { SignConsentForm } from "./sign-consent-dialog";

const sign = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/consents", () => ({ signConsentAction: sign }));

const templates: PatientConsentsView["templates"] = [
  {
    id: "n1",
    kind: "informativa",
    title: "Protección de datos",
    body: "Texto de la cláusula.",
    version: 2,
  },
  {
    id: "m1",
    kind: "comunicaciones",
    title: "Avisos",
    body: "¿Autoriza avisos?",
    version: 1,
  },
];

const onSigned = vi.fn();
const renderForm = (
  props: Partial<React.ComponentProps<typeof SignConsentForm>> = {},
) =>
  render(
    <SignConsentForm
      patientId="p1"
      patientName="Lucía Martín"
      templates={templates}
      onDirty={() => undefined}
      onSigned={onSigned}
      {...props}
    />,
  );

beforeEach(() => {
  sign.mockReset();
  sign.mockResolvedValue({ success: true });
  onSigned.mockReset();
});

describe("recoger una firma", () => {
  it("enseña el texto para leerlo y solo las autorizaciones admiten «No acepta»", () => {
    renderForm();
    expect(
      screen.getByRole("region", { name: "Texto de «Protección de datos»" }),
    ).toHaveTextContent("Texto de la cláusula.");
    expect(screen.queryByLabelText("No acepta")).toBeNull();

    fireEvent.change(screen.getByLabelText("Documento"), {
      target: { value: "m1" },
    });
    expect(screen.getByLabelText("No acepta")).toBeInTheDocument();
  });

  it("sin trazo en el recuadro no se guarda: el recuadro se marca y recibe el foco", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Falta la firma.",
    );
    const pad = screen.getByRole("img", { name: "Recuadro para firmar" });
    expect(pad).toHaveAccessibleDescription(
      expect.stringContaining("Falta la firma en el recuadro."),
    );
    expect(pad).toHaveFocus();
    expect(sign).not.toHaveBeenCalled();
  });

  it("avisa de todo lo que falta a la vez y lleva el foco al primero", async () => {
    renderForm();
    fireEvent.click(screen.getByLabelText(/Su representante/));
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Faltan el nombre del representante, la relación con el paciente, la firma y marcar que lo ha leído.",
    );
    const name = screen.getByLabelText("Nombre del representante");
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(
      "Indica el nombre del representante.",
    );
    expect(screen.getByLabelText("Relación con el paciente")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByRole("checkbox")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    // Al corregir un campo, su aviso desaparece y el resumen se queda con el resto.
    fireEvent.change(name, { target: { value: "Ana Martín" } });
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(
      screen.queryByText("Indica el nombre del representante."),
    ).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Faltan la relación con el paciente, la firma y marcar que lo ha leído.",
    );
    expect(sign).not.toHaveBeenCalled();
  });

  it("propone el primer documento sin firmar y avisa si se elige uno firmado", () => {
    renderForm({ signed: new Map([["n1", "2026-12-01T10:00:00.000Z"]]) });
    const select = screen.getByLabelText("Documento");
    expect(select).toHaveValue("m1");
    // Agrupados por tipo; el firmado lo dice.
    expect(
      within(
        screen.getByRole("group", {
          name: "Cláusula informativa de protección de datos",
        }),
      ).getByRole("option"),
    ).toHaveTextContent("Protección de datos · firmado el 01/12/2026");
    expect(
      within(screen.getByRole("group", { name: "Comunicaciones" })).getByRole(
        "option",
      ),
    ).toHaveTextContent(/^Avisos$/);
    expect(screen.queryByText(/Ya lo firmó/)).toBeNull();

    fireEvent.change(select, { target: { value: "n1" } });
    expect(
      screen.getByText(
        "Ya lo firmó el 01/12/2026. Si firma de nuevo, esta firma sustituye a la anterior.",
      ),
    ).toBeInTheDocument();
  });

  it("con el teclado: nombre escrito y casilla de lectura", async () => {
    renderForm();
    fireEvent.click(screen.getByLabelText("Escribiendo su nombre"));
    fireEvent.change(screen.getByLabelText("Nombre completo de quien firma"), {
      target: { value: "lucia martin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Falta marcar que lo ha leído.",
    );
    const read = screen.getByRole("checkbox", {
      name: "Lucía Martín ha leído el documento y lo ha recibido.",
    });
    expect(read).toHaveFocus();
    expect(read).toHaveAccessibleDescription(
      "Marca que quien firma ha leído el documento.",
    );

    fireEvent.click(read);
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    await waitFor(() => expect(onSigned).toHaveBeenCalled());
    expect(sign).toHaveBeenCalledWith("p1", {
      templateId: "n1",
      templateVersion: 2,
      accepted: true,
      signerType: "paciente",
      signerName: "Lucía Martín",
      signatureMethod: "nombre",
      typedName: "lucia martin",
      confirmed: true,
    });
  });

  it("un representante necesita nombre y relación, y «No acepta» se envía", async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Documento"), {
      target: { value: "m1" },
    });
    fireEvent.click(screen.getByLabelText("No acepta"));
    fireEvent.click(screen.getByLabelText(/Su representante/));
    fireEvent.change(screen.getByLabelText("Nombre del representante"), {
      target: { value: "Ana Martín" },
    });
    fireEvent.click(screen.getByLabelText("Escribiendo su nombre"));
    fireEvent.change(screen.getByLabelText("Nombre completo de quien firma"), {
      target: { value: "Ana Martín" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Falta la relación con el paciente.",
    );
    expect(screen.getByLabelText("Relación con el paciente")).toHaveFocus();

    fireEvent.change(screen.getByLabelText("Relación con el paciente"), {
      target: { value: "Madre" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    await waitFor(() => expect(sign).toHaveBeenCalled());
    expect(sign.mock.calls[0][1]).toMatchObject({
      templateId: "m1",
      accepted: false,
      signerType: "representante",
      signerName: "Ana Martín",
      representativeRelation: "Madre",
    });
  });

  it("enseña el motivo si la API no la acepta", async () => {
    sign.mockResolvedValue({
      error: "El nombre escrito tiene que ser el de quien firma.",
    });
    renderForm();
    fireEvent.click(screen.getByLabelText("Escribiendo su nombre"));
    fireEvent.change(screen.getByLabelText("Nombre completo de quien firma"), {
      target: { value: "Otra" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "El nombre escrito tiene que ser el de quien firma.",
      ),
    );
    expect(onSigned).not.toHaveBeenCalled();
  });
});
