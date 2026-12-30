import Link from "next/link";
import {
  ArrowDownTrayIcon,
  DocumentTextIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SepaMandateForm } from "@/components/platform/sepa-mandate-form";
import { SepaSigningPanel } from "@/components/platform/sepa-signing-panel";
import {
  cancelSepaMandateAction,
  issueSepaSigningLinkAction,
  saveSepaMandateAction,
} from "@/lib/actions/platform";
import { apiFetch } from "@/lib/api";
import type { CreditorCertificateStatus, TenantSepaMandate } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";
import { Notice } from "@/components/ui/notice";

export default async function TenantSepaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [data, certificate] = await Promise.all([
    apiFetch<TenantSepaMandate>(`/platform/tenants/${id}/sepa-mandate`),
    apiFetch<CreditorCertificateStatus>(
      "/platform/creditor-profile/certificate",
    ),
  ]);
  const certificateProblem = !certificate.configured
    ? "No hay certificado digital configurado: las órdenes saldrán sin tu firma."
    : !certificate.usable
      ? "El certificado digital no funciona: no se pueden generar órdenes ni el PDF."
      : certificate.expiringSoon
        ? `El certificado digital caduca en ${certificate.daysLeft} días.`
        : null;
  const action = saveSepaMandateAction.bind(null, id);

  return (
    <div className="space-y-4">
      <PageHeader
        back={{ href: `/platform/${id}`, label: data.tenantName }}
        title="Domiciliación SEPA"
        description={
          data.mandate
            ? `Referencia ${data.mandate.reference}`
            : "Esta clínica aún no tiene orden SEPA."
        }
        actions={
          data.mandate &&
          data.mandate.status !== "firmada" && (
            <Button asChild variant="outline">
              {/* A Route Handler streaming the PDF, not a page — plain <a>
                  so Next doesn't try to client-navigate to it. */}
              <a href={`/platform/${id}/sepa/pdf`} download>
                <ArrowDownTrayIcon data-icon="inline-start" />
                Vista previa del PDF
              </a>
            </Button>
          )
        }
      />
      {certificateProblem && (
        <Notice
          tone="warning"
          role="alert"
          action={
            <Link href="/platform/billing" className="font-medium underline">
              Ver certificado
            </Link>
          }
        >
          <p>{certificateProblem}</p>
        </Notice>
      )}

      {data.mandate && (
        <Card>
          <CardHeader>
            <CardTitle
              icon={PencilSquareIcon}
              accent="lilac"
              className="text-base"
            >
              Firma
            </CardTitle>
            <CardDescription>
              La clínica rellena sus datos y firma desde un enlace, en la web o
              con certificado digital.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SepaSigningPanel
              tenantId={id}
              mandate={data.mandate}
              issueLinkAction={issueSepaSigningLinkAction.bind(null, id)}
              cancelAction={cancelSepaMandateAction.bind(null, id)}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle
            icon={DocumentTextIcon}
            accent="lilac"
            className="text-base"
          >
            Condiciones de la orden
          </CardTitle>
          <CardDescription>
            Plan, cuota y fecha del primer cargo los fijas tú. Los datos del
            titular de la cuenta puedes dejarlos vacíos: los rellena la clínica
            al firmar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SepaMandateForm
            action={action}
            data={data}
            locked={data.mandate?.status === "firmada"}
          />
        </CardContent>
      </Card>
    </div>
  );
}
