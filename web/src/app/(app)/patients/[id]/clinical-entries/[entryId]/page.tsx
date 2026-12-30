import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { notFound } from "next/navigation";
import {
  ArrowDownTrayIcon,
  ArrowsRightLeftIcon,
  DocumentTextIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { AttachmentsPanel } from "@/components/clinical-entries/attachments-panel";
import { ClinicalEntryForm } from "@/components/clinical-entries/clinical-entry-form";
import { ClinicalEntryAddenda } from "@/components/clinical-entries/clinical-entry-addenda";
import { ClinicalEntryHistory } from "@/components/clinical-entries/clinical-entry-history";
import { DiscardDraftButton } from "@/components/clinical-entries/discard-draft-button";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { ReassignDraftDialog } from "@/components/clinical-entries/reassign-draft-dialog";
import { RestrictedConsulta } from "@/components/clinical-entries/restricted-consulta";
import { NextAppointmentBanner } from "@/components/appointments/next-appointment-banner";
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
  offerNextAppointment,
  responsibleLockHint,
  signatureLabel,
} from "@/lib/consultation-signature";
import { nextAppointment } from "@/lib/patient-appointments";
import { getPractitionerOptions } from "@/lib/practitioners";
import {
  FIELD_KIND,
  fieldLabel,
  visibleFields,
  type ConsultationField,
} from "@/lib/consultation-template";
import { ApiError, apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getLastVisit } from "@/lib/last-visit";
import { LastVisitSummary } from "@/components/clinical-entries/last-visit-summary";
import { getResponsibleField } from "@/lib/responsible-options";
import { decodeJwtClaims } from "@/lib/jwt";
import { getSessionToken } from "@/lib/session";
import { getPatientClinicalSummary } from "@/lib/patient-clinical-summary-server";
import { PatientClinicalHeader } from "@/components/patients/patient-clinical-header";
import type {
  Appointment,
  ClinicalEntry,
  ClinicalEntryAddendum,
  ClinicalEntryReassignment,
  ClinicalEntryRevision,
  Paginated,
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

// Reasignaciones del borrador (fase 2): quién, cuándo, de quién a quién y
// por qué.
function ReassignmentHistory({
  items,
}: {
  items: ClinicalEntryReassignment[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle
          icon={ArrowsRightLeftIcon}
          accent="blue"
          className="text-base"
        >
          Reasignaciones
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2 text-sm">
          {items.map((r) => (
            <li key={r.id}>
              <p>
                De {r.fromPractitionerName ?? "—"} a{" "}
                <span className="font-medium">
                  {r.toPractitionerName ?? "—"}
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                {r.byName} · {formatDateTime(r.createdAt)} · Motivo: {r.reason}
              </p>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

export default async function ClinicalEntryDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; entryId: string }>;
  searchParams: Promise<{ firmada?: string }>;
}) {
  const { id, entryId } = await params;
  const { firmada } = await searchParams;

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
  // Escriben consultas y adendas: profesionales y administradores (la API
  // responde 403 a Recepción).
  const canWrite = me.role === "admin" || me.role === "profesional";
  const isAdmin = me.role === "admin";
  const suggestions =
    canWrite &&
    visibleFields(template, entry, enabledFields).includes("referringDoctor")
      ? await getReferringDoctorSuggestions()
      : [];

  // Borrador: solo llegan aquí su autor, su responsable o un administrador (la
  // API responde 404 al resto). Autor y responsable siguen escribiéndolo en el
  // mismo formulario del alta; firma solo el responsable, con su cuenta. Un
  // administrador lo ve en solo lectura, lo descarta o lo reasigna (con
  // motivo). Quién es el usuario se lee del JWT de la cookie sin verificar la
  // firma: solo decide qué se muestra — la API es la que lo impide.
  const isDraft = entry.status === "borrador";
  const meId = decodeJwtClaims(await getSessionToken())?.sub ?? null;
  const isOwnDraft = isDraft && canWriteDraft(entry, meId ?? undefined);
  const doctor = responsibleLabel(entry);
  const writtenBy = writtenByLabel(entry);
  const signature = signatureLabel(entry);

  // Cabecera con alergias, medicación y antecedentes: para quien ve el
  // contenido clínico (Recepción no: la API no le da los antecedentes).
  const patient =
    me.role === "recepcion"
      ? null
      : await apiFetch<Patient>(`/patients/${encodeURIComponent(id)}`);
  const clinicalSummary = patient
    ? await getPatientClinicalSummary(patient)
    : null;

  // La cita de la que sale («Iniciar consulta»), si la hay.
  const appointment = entry.appointmentId
    ? await apiFetch<Appointment>(
        `/appointments/${encodeURIComponent(entry.appointmentId)}`,
      ).catch(() => null)
    : null;
  const appointmentLine = appointment && (
    <p className="text-xs">
      De la cita del {formatDateTime(appointment.scheduledAt)}
    </p>
  );

  if (isDraft) {
    const [responsible, lastVisit, reassignments] = await Promise.all([
      getResponsibleField(id, entry.visitDate),
      isOwnDraft ? getLastVisit(id) : null,
      apiFetch<ClinicalEntryReassignment[]>(
        `/clinical-entries/${encodeURIComponent(entryId)}/reassignments`,
      ).catch(() => [] as ClinicalEntryReassignment[]),
    ]);
    const reassign = isAdmin && (
      <ReassignDraftDialog
        patientId={id}
        entryId={entry.id}
        currentPractitionerId={entry.practitionerUserId}
        options={responsible.options}
      />
    );
    const history = reassignments.length > 0 && (
      <ReassignmentHistory items={reassignments} />
    );

    if (isOwnDraft) {
      // El responsable lo elige quien escribe el borrador; ni su responsable
      // (otra persona) ni, una vez reasignado, nadie lo cambia desde aquí.
      const locked = responsibleLockHint(entry, {
        meId,
        reassigned: reassignments.length > 0,
      });
      return (
        <div className="space-y-4">
          <PageHeader
            back={{
              href: `/patients/${id}`,
              label: "Volver a la ficha del paciente",
            }}
            title="Borrador de consulta"
            description={
              <>
                <DraftBadge savedAt={entry.draftUpdatedAt} />
                {appointmentLine}
              </>
            }
            actions={
              <>
                {reassign}
                <DiscardDraftButton patientId={id} draftId={entry.id} />
              </>
            }
          />
          {clinicalSummary && (
            <PatientClinicalHeader
              summary={clinicalSummary}
              patientId={id}
              className="sticky top-0 z-20 md:top-2"
            />
          )}
          {lastVisit && (
            <LastVisitSummary entry={lastVisit} template={template} />
          )}
          {history}
          {/* overflow-visible: con el recorte de Card, los menús del editor
              se cortarían. */}
          <Card className="overflow-visible">
            <CardContent>
              <ClinicalEntryForm
                template={template}
                enabledFields={enabledFields}
                referringDoctorSuggestions={suggestions}
                action={finalizeClinicalEntryDraftAction.bind(
                  null,
                  id,
                  entry.id,
                )}
                initialValues={entry}
                draftKey={`clinical-entry-draft:draft:${entry.id}`}
                attachmentsPatientId={id}
                exitHref={`/patients/${id}`}
                responsible={{ ...responsible, lockedHint: locked }}
                signing={{ currentUserId: meId }}
                patientAllergies={clinicalSummary}
                serverDraft={{
                  draftId: entry.id,
                  savedAt: entry.draftUpdatedAt,
                  save: saveClinicalEntryDraftAction.bind(null, id),
                }}
              />
            </CardContent>
          </Card>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <PageHeader
          back={{
            href: `/patients/${id}`,
            label: "Volver a la ficha del paciente",
          }}
          title={formatDateTime(entry.visitDate)}
          description={
            <>
              {doctor && <p className="font-medium">{doctor}</p>}
              {writtenBy && <p className="text-xs">{writtenBy}</p>}
              {appointmentLine}
              <div className="mt-1">
                <DraftBadge savedAt={entry.draftUpdatedAt} />
                <p className="mt-1 text-xs">
                  Borrador de otro profesional: puedes verlo, reasignarlo o
                  descartarlo. No cuenta en la historia clínica hasta que lo
                  firme su profesional responsable.
                </p>
              </div>
            </>
          }
          actions={
            <>
              {reassign}
              <DiscardDraftButton patientId={id} draftId={entry.id} />
            </>
          }
        />
        {clinicalSummary && <PatientClinicalHeader summary={clinicalSummary} />}
        {history}
        {visibleFields(template, entry, enabledFields)
          .filter((field) => field === "chiefComplaint" || !!entry[field])
          .map((field) => (
            <Card key={field}>
              <CardHeader>
                <CardTitle className="text-base">
                  {fieldLabel(template, field)}
                </CardTitle>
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
          ))}
        <AttachmentsPanel patientId={id} entryId={entryId} canManage={false} />
      </div>
    );
  }

  // Consulta cerrada (firmada o anterior a la firma): no se edita, no se
  // reasigna ni se elimina. Los cambios van en adendas.
  // Recién firmada: se ofrece dar la próxima cita.
  const offerNext = Boolean(patient) && offerNextAppointment(firmada, entry);
  // Un profesional sin acceso a la Agenda no puede listar citas (la API da 403).
  const canSeeAgenda = me.role !== "profesional" || me.agendaAccess;
  const [revisions, addenda, practitioners, upcoming] = await Promise.all([
    // Historial de cambios de antes de la fase 2 (cuando aún se editaban).
    // Solo para administradores (la API responde 403 al resto).
    isAdmin
      ? apiFetch<ClinicalEntryRevision[]>(
          `/clinical-entries/${encodeURIComponent(entryId)}/revisions`,
        )
      : null,
    canWrite
      ? apiFetch<ClinicalEntryAddendum[]>(
          `/clinical-entries/${encodeURIComponent(entryId)}/addenda`,
        )
      : null,
    offerNext ? getPractitionerOptions() : null,
    // La que ya tenga dada, para no ofrecérsela otra vez.
    offerNext && canSeeAgenda
      ? apiFetch<Paginated<Appointment>>(
          `/appointments?patientId=${encodeURIComponent(id)}&from=${encodeURIComponent(new Date().toISOString())}&pageSize=20`,
        )
      : null,
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        back={{
          href: `/patients/${id}`,
          label: "Volver a la ficha del paciente",
        }}
        title={formatDateTime(entry.visitDate)}
        description={
          <>
            {doctor && <p className="font-medium">{doctor}</p>}
            {writtenBy && <p className="text-xs">{writtenBy}</p>}
            {signature && (
              <p className="text-xs" data-testid="consulta-signature">
                {signature}
              </p>
            )}
            {appointmentLine}
          </>
        }
      />

      {offerNext && patient && (
        <NextAppointmentBanner
          patient={{
            id: patient.id,
            name: `${patient.firstName} ${patient.lastName}`,
          }}
          next={nextAppointment(upcoming?.data)}
          practitioners={practitioners}
          signedBy={entry.practitionerUserId}
        />
      )}

      {clinicalSummary && <PatientClinicalHeader summary={clinicalSummary} />}

      {me.role === "recepcion" && (
        <Card>
          <CardHeader>
            <CardTitle
              icon={DocumentTextIcon}
              accent="lilac"
              className="text-base"
            >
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
            const printHref = PRINTABLE[field];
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

      {/* Una consulta cerrada admite archivos nuevos (un resultado que llega
          después) pero no pierde ninguno. Recepción no ve los adjuntos (son
          contenido clínico). */}
      {me.role !== "recepcion" && (
        <AttachmentsPanel
          patientId={id}
          entryId={entryId}
          canManage={canWrite}
          canRemove={false}
        />
      )}

      {addenda && (
        <Card>
          <CardContent className="pt-6">
            <ClinicalEntryAddenda
              patientId={id}
              entryId={entryId}
              canAdd={canWrite}
              initialAddenda={addenda}
            />
          </CardContent>
        </Card>
      )}

      {revisions && (
        <ClinicalEntryHistory revisions={revisions} template={template} />
      )}
    </div>
  );
}
