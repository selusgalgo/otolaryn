import { BanknotesIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CertificateStatus } from "@/components/platform/certificate-status";
import { CreditorProfileForm } from "@/components/platform/creditor-profile-form";
import { updateCreditorProfileAction } from "@/lib/actions/platform";
import { apiFetch } from "@/lib/api";
import type { CreditorCertificateStatus, CreditorProfile } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";
import { Notice } from "@/components/ui/notice";

export default async function BillingPage() {
  const [creditor, certificate] = await Promise.all([
    apiFetch<CreditorProfile>("/platform/creditor-profile"),
    apiFetch<CreditorCertificateStatus>(
      "/platform/creditor-profile/certificate",
    ),
  ]);

  // Seeded empty by the migration (the repository is public, so the creditor's
  // real details are never committed): nothing can be issued until they're set.
  const creditorComplete = [
    creditor.name,
    creditor.taxId,
    creditor.address,
    creditor.postalCode,
    creditor.city,
    creditor.province,
    creditor.country,
    creditor.email,
    creditor.phone,
    creditor.sepaCreditorId,
  ].every((value) => value.trim() !== "");

  return (
    <div className="space-y-4">
      <PageHeader title="Datos de facturación" />
      {!creditorComplete && (
        <Notice
          tone="warning"
          role="alert"
          title="Faltan los datos del acreedor."
        >
          <p>
            Complétalos y guarda el formulario: hasta entonces no se puede
            generar ninguna orden de domiciliación ni instalar el certificado
            digital.
          </p>
        </Notice>
      )}
      <Card>
        <CardHeader>
          <CardTitle icon={BanknotesIcon} accent="blue" className="text-base">
            Acreedor SEPA
          </CardTitle>
          <CardDescription>
            Aparecen como acreedor en todas las órdenes de domiciliación que se
            generan para las clínicas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreditorProfileForm
            action={updateCreditorProfileAction}
            initialProfile={creditor}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle icon={ShieldCheckIcon} accent="blue" className="text-base">
            Certificado digital
          </CardTitle>
          <CardDescription>
            Con él se firma automáticamente cada orden de domiciliación antes de
            enviarla a la clínica.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CertificateStatus
            status={certificate}
            creditorTaxId={creditor.taxId}
          />
        </CardContent>
      </Card>
    </div>
  );
}
