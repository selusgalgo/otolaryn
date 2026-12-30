"use client";

import Link from "next/link";
import {
  ClipboardDocumentListIcon,
  ExclamationTriangleIcon,
  ShieldExclamationIcon,
} from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ROW_LINK,
  RowChevron,
  RowText,
  TintIcon,
} from "@/components/ui/icon-row";
import { signedTemplates } from "@/lib/consents";
import type { PatientConsentsView } from "@/lib/types";
import { SignConsentDialog } from "./sign-consent-dialog";

const TITLE = "Pendiente en esta ficha";

// Lo que le falta a esta ficha, en una tarjeta justo debajo del nombre: la
// cláusula de protección de datos sin firmar y la ficha clínica sin empezar.
// Antes eran dos avisos a todo lo ancho por encima del nombre, y en el móvil
// llenaban la primera pantalla antes de saber de quién era la ficha. Las
// alergias no van aquí: siguen como aviso propio, arriba de lo clínico.
// Cada fila se pulsa entera y lleva a resolverlo. Sin nada pendiente, no hay
// tarjeta.
export function PatientPendingCard({
  patientId,
  patientName,
  consents,
  missing,
}: {
  patientId: string;
  patientName: string;
  consents: PatientConsentsView;
  // «alergias, medicación…» si la ficha clínica está sin empezar; si no, null.
  missing: string | null;
}) {
  const privacyPending = consents.privacyNotice === "pending";
  if (!privacyPending && !missing) return null;
  const notice = consents.templates.find((t) => t.kind === "informativa");
  const privacy = (
    <>
      <TintIcon icon={ShieldExclamationIcon} tint="sand" />
      <RowText
        title="Falta la cláusula de protección de datos"
        detail={`${patientName} aún no la ha firmado.`}
      />
    </>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle icon={ExclamationTriangleIcon} accent="sand">
          <h2 className="text-base">{TITLE}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul aria-label={TITLE} className="divide-y">
          {privacyPending && (
            <li>
              {notice ? (
                <SignConsentDialog
                  patientId={patientId}
                  patientName={patientName}
                  templates={consents.templates}
                  signed={signedTemplates(consents.consents)}
                  initialTemplateId={notice.id}
                  trigger={
                    <button type="button" className={ROW_LINK}>
                      {privacy} <span className="sr-only">Recogerla ahora</span>
                      <RowChevron />
                    </button>
                  }
                />
              ) : (
                // Sin cláusula que firmar (la clínica no tiene ninguna
                // activa): se dice, pero aquí no hay nada que pulsar.
                <div className="flex min-h-14 items-center gap-3 py-2 text-sm">
                  {privacy}
                </div>
              )}
            </li>
          )}
          {missing && (
            <li>
              <Link
                href={`/patients/${patientId}/first-record`}
                className={ROW_LINK}
              >
                <TintIcon icon={ClipboardDocumentListIcon} tint="sky" />
                <RowText
                  title="Ficha sin completar"
                  detail={`Faltan ${missing}. Se rellena todo de una vez.`}
                />{" "}
                <span className="sr-only">Completar primera ficha</span>
                <RowChevron />
              </Link>
            </li>
          )}
        </ul>
      </CardContent>
    </Card>
  );
}
