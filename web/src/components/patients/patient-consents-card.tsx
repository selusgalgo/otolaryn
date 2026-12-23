"use client";

import Link from "next/link";
import {
  DocumentArrowDownIcon,
  NoSymbolIcon,
} from "@heroicons/react/24/outline";
import { ConfirmActionButton } from "@/components/settings/confirm-action-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { revokeConsentAction } from "@/lib/actions/consents";
import { CONSENT_KIND_LABELS, formatConsentDate } from "@/lib/consents";
import { cn } from "@/lib/utils";
import type { PatientConsentSummary, PatientConsentsView } from "@/lib/types";
import { SignConsentDialog } from "./sign-consent-dialog";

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

// Consentimientos y protección de datos del paciente: lo que ha firmado (y
// qué está revocado), con su PDF, y el botón para recoger una firma. Qué
// puede hacer cada uno lo decide la API (canRead, canRevoke, templates).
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
  const notice = templates.find((t) => t.kind === "informativa");

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Consentimientos</CardTitle>
        {templates.length > 0 && (
          <SignConsentDialog
            patientId={patientId}
            patientName={patientName}
            templates={templates}
            trigger={
              <Button size="sm" variant="outline">
                Recoger firma
              </Button>
            }
          />
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {privacyNotice === "pending" && notice && (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p>
              Falta que firme la cláusula informativa de protección de datos.
            </p>
            <SignConsentDialog
              patientId={patientId}
              patientName={patientName}
              templates={templates}
              initialTemplateId={notice.id}
              trigger={
                <Button size="sm" variant="outline" className="w-fit">
                  Recogerla ahora
                </Button>
              }
            />
          </div>
        )}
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

        {consents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {templates.length === 0 && privacyNotice === "none" && !isAdmin
              ? "La clínica aún no tiene textos para firmar."
              : "Sin firmas todavía."}
          </p>
        ) : (
          <ul className="divide-y">
            {consents.map((consent) => {
              const badge = status(consent);
              return (
                <li
                  key={consent.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-1">
                    <p
                      className={cn(
                        "text-sm font-medium break-words hyphens-auto",
                        consent.revokedAt && "text-muted-foreground",
                      )}
                    >
                      {consent.title}
                    </p>
                    <p className="text-xs break-words text-muted-foreground">
                      {CONSENT_KIND_LABELS[consent.kind]} · v
                      {consent.templateVersion} · Firmado el{" "}
                      {formatConsentDate(consent.signedAt)} por{" "}
                      {consent.signerName}
                      {consent.signerType === "representante" &&
                        ` (${consent.representativeRelation})`}
                      {consent.signatureMethod === "nombre" &&
                        ", con el nombre escrito"}
                      . Lo recogió {consent.collectedByName}.
                    </p>
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2 py-1 text-xs font-medium",
                        badge.className,
                      )}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {consent.canRead && (
                      <Button asChild variant="ghost" size="icon">
                        <a
                          href={`/patients/${patientId}/consents/${consent.id}/pdf`}
                          target="_blank"
                          rel="noopener"
                          aria-label={`PDF de «${consent.title}»`}
                        >
                          <DocumentArrowDownIcon />
                        </a>
                      </Button>
                    )}
                    {consent.canRevoke && (
                      <ConfirmActionButton
                        icon={<NoSymbolIcon />}
                        accessibleLabel={`Revocar: ${consent.title}`}
                        title={`¿Revocar «${consent.title}»?`}
                        description="Queda constancia de que el paciente lo retira hoy. La firma y su PDF se conservan, marcados como revocados. Si cambia de opinión, se firma de nuevo."
                        confirm="Revocar"
                        done="Consentimiento revocado."
                        destructive
                        onConfirm={() =>
                          revokeConsentAction(patientId, consent.id)
                        }
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {isAdmin && (
          <p className="border-t pt-3 text-sm">
            <Link
              href={`/users/access-log?patientId=${patientId}`}
              className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Ver quién ha accedido a esta ficha
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
