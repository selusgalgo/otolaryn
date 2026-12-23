import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PatientConsentSummary, PatientConsentsView } from "@/lib/types";
import {
  PatientConsentsCard,
  PrivacyNoticeBanner,
} from "./patient-consents-card";

const revoke = vi.hoisted(() => vi.fn(() => Promise.resolve({})));
vi.mock("@/lib/actions/consents", () => ({
  signConsentAction: vi.fn(),
  revokeConsentAction: revoke,
}));

const consent = (
  over: Partial<PatientConsentSummary> = {},
): PatientConsentSummary => ({
  id: "c1",
  templateId: "n1",
  kind: "informativa",
  title: "Protección de datos",
  templateVersion: 1,
  accepted: true,
  signerType: "paciente",
  signerName: "Lucía Martín",
  representativeRelation: null,
  signatureMethod: "trazo",
  collectedByName: "Nuria Serra",
  signedAt: "2026-12-23T09:05:00.000Z",
  revokedAt: null,
  revokedByName: null,
  canRead: true,
  canRevoke: true,
  ...over,
});

const notice = {
  id: "n1",
  kind: "informativa" as const,
  title: "Protección de datos",
  body: "Texto.",
  version: 1,
};

const renderCard = (view: PatientConsentsView, isAdmin = false) =>
  render(
    <PatientConsentsCard
      patientId="p1"
      patientName="Lucía Martín"
      view={view}
      isAdmin={isAdmin}
    />,
  );

describe("consentimientos en la ficha", () => {
  it("el aviso de la cláusula pendiente va arriba de la ficha, con el botón para recogerla", async () => {
    const view: PatientConsentsView = {
      consents: [],
      templates: [notice],
      privacyNotice: "pending",
    };
    render(
      <PrivacyNoticeBanner
        patientId="p1"
        patientName="Lucía Martín"
        view={view}
      />,
    );
    expect(
      screen.getByText("Falta la cláusula de protección de datos"),
    ).toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Recogerla ahora" }));
    expect(screen.getByLabelText("Documento")).toHaveValue("n1");

    // En la tarjeta ya no se repite.
    renderCard(view);
    expect(
      screen.getAllByText("Falta la cláusula de protección de datos"),
    ).toHaveLength(1);
  });

  it("sin cláusula pendiente no hay aviso", () => {
    const { container } = render(
      <PrivacyNoticeBanner
        patientId="p1"
        patientName="Lucía Martín"
        view={{
          consents: [consent()],
          templates: [notice],
          privacyNotice: "signed",
        }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("solo ofrece el PDF y revocar a quien puede; revocar va en «Más acciones» y pide confirmación", async () => {
    const user = userEvent.setup();
    renderCard({
      consents: [
        consent(),
        consent({
          id: "c2",
          templateId: "t2",
          kind: "procedimiento",
          title: "Amigdalectomía",
          canRead: false,
          canRevoke: false,
        }),
      ],
      templates: [notice],
      privacyNotice: "signed",
    });
    const [own, procedure] = screen.getAllByRole("listitem");
    const pdf = within(own).getByRole("link", {
      name: "PDF de «Protección de datos»",
    });
    expect(pdf).toHaveAttribute("href", "/patients/p1/consents/c1/pdf");
    expect(pdf).toHaveTextContent("PDF");
    expect(within(procedure).queryByRole("link")).toBeNull();
    expect(within(procedure).queryByRole("button")).toBeNull();
    expect(within(own).getByText("Vigente")).toBeInTheDocument();
    expect(within(own).getByText(/Versión 1 · Firmado el/)).toBeInTheDocument();

    await user.click(
      within(own).getByRole("button", {
        name: "Más acciones: Protección de datos",
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Revocar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "¿Revocar «Protección de datos»?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Revocar" }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith("p1", "c1"));
    // El foco vuelve al botón de la fila, no se pierde en la página.
    await waitFor(() =>
      expect(
        within(own).getByRole("button", {
          name: "Más acciones: Protección de datos",
        }),
      ).toHaveFocus(),
    );
  });

  it("agrupa las firmas de un mismo documento: la vigente y, plegadas, las anteriores", () => {
    renderCard({
      consents: [
        consent({ id: "c3", templateVersion: 2 }),
        consent({
          id: "c1",
          revokedAt: "2026-12-20T10:00:00.000Z",
          revokedByName: "Elena Ruiz",
          canRevoke: false,
        }),
      ],
      templates: [notice],
      privacyNotice: "signed",
    });
    expect(screen.getAllByText("Protección de datos")).toHaveLength(1);
    const history = screen.getByText("Firmas anteriores (1)");
    expect(history.closest("details")).not.toHaveAttribute("open");
    expect(
      screen.getByText(/Versión 1 · .* Lo revocó Elena Ruiz\./),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "PDF de «Protección de datos»" }),
    ).toHaveAttribute("href", "/patients/p1/consents/c3/pdf");
    expect(
      screen.getByRole("link", {
        name: "PDF de «Protección de datos» del 23/12/2026",
        hidden: true,
      }),
    ).toHaveAttribute("href", "/patients/p1/consents/c1/pdf");
  });

  it("una negativa se cambia y un revocado se vuelve a firmar, con su documento elegido", async () => {
    const user = userEvent.setup();
    const marketing = {
      id: "m1",
      kind: "comunicaciones" as const,
      title: "Avisos",
      body: "¿Autoriza avisos?",
      version: 1,
    };
    renderCard({
      consents: [
        consent({
          id: "c4",
          templateId: "m1",
          kind: "comunicaciones",
          title: "Avisos",
          accepted: false,
          canRevoke: false,
        }),
        consent({
          revokedAt: "2026-12-24T16:30:00.000Z",
          revokedByName: "Elena Ruiz",
          canRevoke: false,
        }),
      ],
      templates: [notice, marketing],
      privacyNotice: "pending",
    });

    await user.click(
      screen.getByRole("button", { name: "Más acciones: Avisos" }),
    );
    expect(screen.queryByRole("menuitem", { name: "Revocar" })).toBeNull();
    await user.click(
      screen.getByRole("menuitem", { name: "Cambiar respuesta" }),
    );
    expect(await screen.findByLabelText("Documento")).toHaveValue("m1");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(
      screen.getByRole("button", {
        name: "Más acciones: Protección de datos",
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Volver a firmar" }));
    expect(await screen.findByLabelText("Documento")).toHaveValue("n1");
  });

  it("dice qué está revocado y qué no se acepta", () => {
    renderCard({
      consents: [
        consent({
          revokedAt: "2026-12-24T16:30:00.000Z",
          canRevoke: false,
        }),
        consent({ id: "c3", kind: "comunicaciones", accepted: false }),
      ],
      templates: [],
      privacyNotice: "pending",
    });
    expect(screen.getByText("Revocado el 24/12/2026")).toBeInTheDocument();
    expect(screen.getByText("No acepta")).toBeInTheDocument();
  });

  it("al administrador le ofrece añadir la cláusula si la clínica no tiene", () => {
    renderCard({ consents: [], templates: [], privacyNotice: "none" }, true);
    expect(
      screen.getByRole("link", { name: "Añadirla en Configuración" }),
    ).toHaveAttribute("href", "/settings#consents");
  });

  it("a los demás no", () => {
    renderCard({ consents: [], templates: [], privacyNotice: "none" });
    expect(screen.queryByRole("link")).toBeNull();
    expect(
      screen.getByText("La clínica aún no tiene textos para firmar."),
    ).toBeInTheDocument();
  });
});
