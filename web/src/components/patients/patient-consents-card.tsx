"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowPathIcon,
  DocumentArrowDownIcon,
  NoSymbolIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";
import { ConfirmActionButton } from "@/components/settings/confirm-action-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RowActions, type RowAction } from "@/components/ui/row-actions";
import { revokeConsentAction } from "@/lib/actions/consents";
import {
  CONSENT_KIND_LABELS,
  formatConsentDate,
  groupConsents,
  signedTemplates,
} from "@/lib/consents";
import { cn } from "@/lib/utils";
import type { PatientConsentSummary, PatientConsentsView } from "@/lib/types";
import { CONSENTS_HEADING_ID, SignConsentDialog } from "./sign-consent-dialog";

function status(consent: PatientConsentSummary) {
  if (consent.revokedAt)
    return {
      label: `Revocado el ${formatConsentDate(consent.revokedAt)}`,
      className: "bg-muted text-muted-foreground",
    };
  if (!consent.accepted)
    return { label: "No acepta", className: "bg-amber-100 text-amber-900" };
  return { label: "Vigente", className: "bg-emerald-100 text-emerald-800" };
}

function StatusBadge({ consent }: { consent: PatientConsentSummary }) {
  const badge = status(consent);
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-1 text-xs font-medium",
        badge.className,
      )}
    >
      {badge.label}
    </span>
  );
}

// Versión, cuándo, quién firma y cómo, quién lo recogió y, si se revocó,
// quién lo hizo.
function SignatureDetails({ consent }: { consent: PatientConsentSummary }) {
  return (
    <>
      Versión {consent.templateVersion} · Firmado el{" "}
      {formatConsentDate(consent.signedAt)} por {consent.signerName}
      {consent.signerType === "representante" &&
        ` (${consent.representativeRelation})`}
      {consent.signatureMethod === "nombre" && ", con el nombre escrito"}. Lo
      recogió {consent.collectedByName}.
      {consent.revokedByName && ` Lo revocó ${consent.revokedByName}.`}
    </>
  );
}

// El PDF de una firma, con texto: un icono suelto no dice qué es. Las
// firmas anteriores llevan su fecha en el nombre, para no confundirlas con la
// vigente.
function PdfLink({
  patientId,
  consent,
  previous,
}: {
  patientId: string;
  consent: PatientConsentSummary;
  previous?: boolean;
}) {
  const name = previous
    ? `PDF de «${consent.title}» del ${formatConsentDate(consent.signedAt)}`
    : `PDF de «${consent.title}»`;
  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className="h-8 gap-1 px-2 text-xs"
    >
      <a
        href={`/patients/${patientId}/consents/${consent.id}/pdf`}
        target="_blank"
        rel="noopener"
        aria-label={name}
        title={`${name} (se abre en otra pestaña)`}
      >
        <DocumentArrowDownIcon />
        <span>PDF</span>
      </a>
    </Button>
  );
}

// Falta la cláusula informativa: el aviso va arriba de la ficha, donde se ve
// al entrar (en la tarjeta quedaba al final de la columna en tableta y
// móvil), con el botón para recogerla ahí mismo.
export function PrivacyNoticeBanner({
  patientId,
  patientName,
  view,
}: {
  patientId: string;
  patientName: string;
  view: PatientConsentsView;
}) {
  if (view.privacyNotice !== "pending") return null;
  const notice = view.templates.find((t) => t.kind === "informativa");
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <p className="font-medium text-amber-900">
          Falta la cláusula de protección de datos
        </p>
        <p className="text-sm text-amber-800">
          {patientName} aún no ha firmado la cláusula informativa de la clínica.
        </p>
      </div>
      {notice && (
        <SignConsentDialog
          patientId={patientId}
          patientName={patientName}
          templates={view.templates}
          signed={signedTemplates(view.consents)}
          initialTemplateId={notice.id}
          trigger={
            <Button variant="outline" className="shrink-0">
              Recogerla ahora
            </Button>
          }
        />
      )}
    </div>
  );
}

// Consentimientos y protección de datos del paciente: una fila por
// documento con su firma vigente (las anteriores, plegadas), su PDF y, en
// «Más acciones», revocar o volver a firmar. Qué puede hacer cada uno lo
// decide la API (canRead, canRevoke, templates).
export function PatientConsentsCard({
  patientId,
  patientName,
  view,
  isAdmin,
}: {
  patientId: string;
  patientName: string;
  view: PatientConsentsView;
  isAdmin: boolean;
}) {
  const { consents, templates, privacyNotice } = view;
  const groups = groupConsents(consents);
  const signed = signedTemplates(consents);
  const collectable = new Set(templates.map((t) => t.id));

  // Los diálogos de las acciones del menú van fuera de él (como en
  // PatientRowActions): el menú se cierra al elegir y el diálogo sigue.
  const [revoking, setRevoking] = useState<PatientConsentSummary>();
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [resigning, setResigning] = useState<string>();
  const [resignOpen, setResignOpen] = useState(false);

  // Al cerrar un diálogo abierto desde «Más acciones», el foco vuelve a ese
  // botón (el menú ya no existe); si la fila no está, al título.
  function focusRowMenu(event: Event, title?: string) {
    const label = `Más acciones: ${title ?? ""}`;
    const target =
      [...document.querySelectorAll<HTMLElement>("button[aria-label]")].find(
        (button) => button.getAttribute("aria-label") === label,
      ) ?? document.getElementById(CONSENTS_HEADING_ID);
    if (!target) return;
    event.preventDefault();
    target.focus();
  }

  function actionsFor(consent: PatientConsentSummary): RowAction[] {
    const actions: RowAction[] = [];
    const canSignAgain =
      consent.templateId !== null && collectable.has(consent.templateId);
    const signAgain = () => {
      setResigning(consent.templateId ?? undefined);
      setResignOpen(true);
    };
    if (!consent.revokedAt && !consent.accepted && canSignAgain)
      actions.push({
        id: "change",
        label: "Cambiar respuesta",
        icon: <PencilSquareIcon />,
        onSelect: signAgain,
        overflowOnly: true,
      });
    if (consent.revokedAt && canSignAgain)
      actions.push({
        id: "resign",
        label: "Volver a firmar",
        icon: <ArrowPathIcon />,
        onSelect: signAgain,
        overflowOnly: true,
      });
    if (consent.canRevoke)
      actions.push({
        id: "revoke",
        label: "Revocar",
        icon: <NoSymbolIcon />,
        onSelect: () => {
          setRevoking(consent);
          setRevokeOpen(true);
        },
        destructive: true,
        overflowOnly: true,
      });
    return actions;
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle
          id={CONSENTS_HEADING_ID}
          tabIndex={-1}
          className="scroll-mt-4 text-base focus-visible:outline-none"
        >
          Consentimientos
        </CardTitle>
        {templates.length > 0 && (
          <SignConsentDialog
            patientId={patientId}
            patientName={patientName}
            templates={templates}
            signed={signed}
            trigger={
              <Button size="sm" variant="outline">
                Recoger firma
              </Button>
            }
          />
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {privacyNotice === "none" && isAdmin && (
          <p className="text-sm text-muted-foreground">
            La clínica aún no tiene cláusula informativa.{" "}
            <Link
              href="/settings#consents"
              className="text-foreground underline underline-offset-2"
            >
              Añadirla en Configuración
            </Link>
          </p>
        )}

        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {templates.length === 0 && privacyNotice === "none" && !isAdmin
              ? "La clínica aún no tiene textos para firmar."
              : "Sin firmas todavía."}
          </p>
        ) : (
          <ul className="divide-y">
            {groups.map(({ key, current, history }) => (
              <li key={key} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p
                      className={cn(
                        "text-sm font-medium break-words hyphens-auto",
                        current.revokedAt && "text-muted-foreground",
                      )}
                    >
                      {current.title}
                    </p>
                    <p className="text-xs break-words text-muted-foreground">
                      {CONSENT_KIND_LABELS[current.kind]} ·{" "}
                      <SignatureDetails consent={current} />
                    </p>
                    <StatusBadge consent={current} />
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {current.canRead && (
                      <PdfLink patientId={patientId} consent={current} />
                    )}
                    <RowActions
                      overflowLabel={`Más acciones: ${current.title}`}
                      actions={actionsFor(current)}
                    />
                  </div>
                </div>
                {history.length > 0 && (
                  <details className="group text-xs">
                    <summary className="w-fit cursor-pointer rounded text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                      Firmas anteriores ({history.length})
                    </summary>
                    <ul className="mt-2 space-y-2 border-l pl-3">
                      {history.map((consent) => (
                        <li
                          key={consent.id}
                          className="flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="break-words text-muted-foreground">
                              <SignatureDetails consent={consent} />
                            </p>
                            <StatusBadge consent={consent} />
                          </div>
                          {consent.canRead && (
                            <PdfLink
                              patientId={patientId}
                              consent={consent}
                              previous
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <ConfirmActionButton
        open={revokeOpen}
        onOpenChange={setRevokeOpen}
        onCloseAutoFocus={(event) => focusRowMenu(event, revoking?.title)}
        title={`¿Revocar «${revoking?.title ?? ""}»?`}
        description="Queda constancia de que el paciente lo retira hoy. La firma y su PDF se conservan, marcados como revocados. Si cambia de opinión, se firma de nuevo."
        confirm="Revocar"
        done="Consentimiento revocado."
        destructive
        onConfirm={() =>
          revoking
            ? revokeConsentAction(patientId, revoking.id)
            : Promise.resolve({})
        }
      />
      {resigning && (
        <SignConsentDialog
          key={resigning}
          patientId={patientId}
          patientName={patientName}
          templates={templates}
          signed={signed}
          initialTemplateId={resigning}
          open={resignOpen}
          onOpenChange={setResignOpen}
        />
      )}
    </Card>
  );
}
