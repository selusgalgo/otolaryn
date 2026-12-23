import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const renderForm = () =>
  render(
    <SignConsentForm
      patientId="p1"
      patientName="Lucía Martín"
      templates={templates}
      onDirty={() => undefined}
      onSigned={onSigned}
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

  it("sin trazo en el recuadro no se guarda", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Falta la firma en el recuadro.",
    );
    expect(sign).not.toHaveBeenCalled();
  });

  it("con el teclado: nombre escrito y casilla de lectura", async () => {
    renderForm();
    fireEvent.click(screen.getByLabelText("Escribiendo su nombre"));
    fireEvent.change(screen.getByLabelText("Nombre completo de quien firma"), {
      target: { value: "lucia martin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar firma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Marca que quien firma ha leído el documento.",
    );

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Lucía Martín ha leído el documento y lo ha recibido.",
      }),
    );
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
      "Indica qué relación tiene con el paciente.",
    );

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
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El nombre escrito tiene que ser el de quien firma.",
    );
    expect(onSigned).not.toHaveBeenCalled();
  });
});
