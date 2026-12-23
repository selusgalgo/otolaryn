import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { notFound } from "next/navigation";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { AttachmentsPanel } from "@/components/clinical-entries/attachments-panel";
import { ClinicalEntryForm } from "@/components/clinical-entries/clinical-entry-form";
import { ClinicalEntryHistory } from "@/components/clinical-entries/clinical-entry-history";
import { DeleteClinicalEntryButton } from "@/components/clinical-entries/delete-clinical-entry-button";
import { DiscardDraftButton } from "@/components/clinical-entries/discard-draft-button";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { EditClinicalEntryDialog } from "@/components/clinical-entries/edit-clinical-entry-dialog";
import { RestrictedConsulta } from "@/components/clinical-entries/restricted-consulta";
import {
  finalizeClinicalEntryDraftAction,
  getReferringDoctorSuggestions,
  saveClinicalEntryDraftAction,
} from "@/lib/actions/clinical-entries";
import { getClinicConsultationConfig } from "@/lib/clinic-consultation-template";
import {
  canWriteDraft,
  responsibleLabel,
  writtenByLabel,
} from "@/lib/consultation-people";
import {
  FIELD_KIND,
  fieldLabel,
  visibleFields,
  type ConsultationField,
} from "@/lib/consultation-template";
import { ApiError, apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getResponsibleField } from "@/lib/responsible-options";
import { decodeJwtClaims } from "@/lib/jwt";
import { getSessionToken } from "@/lib/session";
import { getPatientClinicalSummary } from "@/lib/patient-clinical-summary-server";
import { PatientClinicalHeader } from "@/components/patients/patient-clinical-header";
import type {
  ClinicalEntry,
  ClinicalEntryRevision,
  Patient,
} from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";

// Campos con su propio PDF imprimible (ruta hermana de esta página).
const PRINTABLE: Partial<Record<ConsultationField, string>> = {
  treatment: "treatment-pdf",
  report: "report-pdf",
};

// En la zona horaria de la clínica, no en la del proceso que pinta la
// página (el servidor): con el servidor en UTC una consulta de las 18:30
// salía a las 17:30, y una de madrugada, con el día anterior.
function formatDateTime(iso: string): string {
  return formatInClinicTimeZone(iso, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function ClinicalEntryDetailPage({
  params,
}: {
  params: Promise<{ id: string; entryId: string }>;
}) {
  const { id, entryId } = await params;

  let entry: ClinicalEntry;
  try {
    entry = await apiFetch<ClinicalEntry>(`/clinical-entries/${entryId}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      notFound();
    }
    throw err;
  }

  // The entry id resolved, but it belongs to a different patient than the
  // one in the URL — treat it the same as "not found" rather than silently
  // rendering data under the wrong patient's page.
  if (entry.patientId !== id) {
    notFound();
  }

  const me = await getCurrentUser();
  const { template, fields: enabledFields } =
    await getClinicConsultationConfig();
  const canEdit = me.role === "admin" || me.role === "profesional";
  const suggestions =
    canEdit &&
    visibleFields(template, entry, enabledFields).includes("referringDoctor")
      ? await getReferringDoctorSuggestions()
      : [];

  // Borrador (aún no firmada): solo llega aquí su autor o un administrador (la
  // API responde 404 al resto). El autor sigue escribiéndolo en el mismo
  // formulario del alta, ya con su borrador del servidor; un administrador lo
  // ve en solo lectura y puede descartarlo. Nunca se edita, elimina ni imprime
  // como una consulta firmada. Quién es el autor se lee del JWT de la cookie sin
  // verificar la firma: solo decide qué se muestra — la API es la que impide
  // editar un borrador ajeno.
  const isDraft = entry.status === "borrador";
  const isOwnDraft =
    isDraft &&
    canWriteDraft(entry, decodeJwtClaims(await getSessionToken())?.sub);
  const doctor = responsibleLabel(entry);
  const writtenBy = writtenByLabel(entry);

  // Cabecera con alergias, medicación y antecedentes: para quien ve el
  // contenido clínico (Recepción no: la API no le da los antecedentes).
  const clinicalSummary =
    me.role === "recepcion"
      ? null
      : await getPatientClinicalSummary(
          await apiFetch<Patient>(`/patients/${encodeURIComponent(id)}`),
        );

  if (isOwnDraft) {
    const responsible = await getResponsibleField(id, entry.visitDate);
    return (
      <div className="space-y-4">
        <PageHeader
          back={{
            href: `/patients/${id}`,
            label: "Volver a la ficha del paciente",
          }}
          title="Borrador de consulta"
          description={<DraftBadge savedAt={entry.draftUpdatedAt} />}
          actions={<DiscardDraftButton patientId={id} draftId={entry.id} />}
        />
        {clinicalSummary && (
          <PatientClinicalHeader
            summary={clinicalSummary}
            className="sticky top-0 z-20"
          />
        )}
        <ClinicalEntryForm
          template={template}
          enabledFields={enabledFields}
          referringDoctorSuggestions={suggestions}
          action={finalizeClinicalEntryDraftAction.bind(null, id, entry.id)}
          initialValues={entry}
          draftKey={`clinical-entry-draft:draft:${entry.id}`}
          attachmentsPatientId={id}
          responsible={responsible}
          serverDraft={{
            draftId: entry.id,
            savedAt: entry.draftUpdatedAt,
            save: saveClinicalEntryDraftAction.bind(null, id),
          }}
        />
      </div>
    );
  }

  // Quién ha editado la consulta ya firmada, cuándo y qué había antes. Solo
  // para administradores (la API responde 403 al resto).
  const revisions =
    me.role === "admin" && !isDraft
      ? await apiFetch<ClinicalEntryRevision[]>(
          `/clinical-entries/${encodeURIComponent(entryId)}/revisions`,
        )
      : null;

  return (
    <div className="space-y-4">
      <PageHeader
        back={{
          href: `/patients/${id}`,
          label: "Volver a la ficha del paciente",
        }}
        title={formatDateTime(entry.visitDate)}
        description={
          (doctor || writtenBy || isDraft) && (
            <>
              {doctor && <p className="font-medium">{doctor}</p>}
              {writtenBy && <p className="text-xs">{writtenBy}</p>}
              {isDraft && (
                <div className="mt-1">
                  <DraftBadge savedAt={entry.draftUpdatedAt} />
                  <p className="mt-1 text-xs">
                    Borrador de otro profesional: solo puedes verlo y
                    descartarlo. No cuenta en la historia clínica hasta que lo
                    firme quien lo escribe o su profesional responsable.
                  </p>
                </div>
              )}
            </>
          )
        }
        actions={
          isDraft ? (
            <DiscardDraftButton patientId={id} draftId={entry.id} />
          ) : (
            <>
              {canEdit && (
                <EditClinicalEntryDialog
                  entry={entry}
                  template={template}
                  enabledFields={enabledFields}
                  referringDoctorSuggestions={suggestions}
                  clinicalSummary={clinicalSummary}
                />
              )}
              {me.role === "admin" && (
                <DeleteClinicalEntryButton patientId={id} entryId={entryId} />
              )}
            </>
          )
        }
      />

      {clinicalSummary && <PatientClinicalHeader summary={clinicalSummary} />}

      {me.role === "recepcion" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Contenido de la consulta
            </CardTitle>
          </CardHeader>
          <CardContent>
            <RestrictedConsulta
              entry={entry}
              pageHref={`/patients/${id}/clinical-entries/${entryId}`}
            />
          </CardContent>
        </Card>
      )}

      {/* Campos según la plantilla de la clínica, en su orden. El primero
          (Motivo / Enfermedad actual) sale siempre; el resto solo si tiene
          texto. Tratamiento e Informe se pueden imprimir. */}
      {me.role !== "recepcion" &&
        visibleFields(template, entry, enabledFields)
          .filter((field) => field === "chiefComplaint" || !!entry[field])
          .map((field) => {
            const printHref = isDraft ? null : PRINTABLE[field];
            return (
              <Card key={field}>
                <CardHeader
                  className={
                    printHref
                      ? "flex flex-row items-center justify-between"
                      : undefined
                  }
                >
                  <CardTitle className="text-base">
                    {fieldLabel(template, field)}
                  </CardTitle>
                  {printHref && (
                    <Button asChild size="sm" variant="outline">
                      <a
                        href={`/patients/${id}/clinical-entries/${entryId}/${printHref}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ArrowDownTrayIcon data-icon="inline-start" />
                        Imprimir
                      </a>
                    </Button>
                  )}
                </CardHeader>
                {FIELD_KIND[field] === "rich" ? (
                  <CardContent>
                    <RichTextContent html={entry[field] ?? ""} />
                  </CardContent>
                ) : (
                  <CardContent className="whitespace-pre-wrap text-sm">
                    {entry[field]}
                  </CardContent>
                )}
              </Card>
            );
          })}

      {/* Médicos y administradores; se añaden y quitan desde «Editar».
          Recepción no ve los adjuntos (son contenido clínico). */}
      {me.role !== "recepcion" && (
        <AttachmentsPanel patientId={id} entryId={entryId} canManage={false} />
      )}

      {revisions && (
        <ClinicalEntryHistory revisions={revisions} template={template} />
      )}
    </div>
  );
}
