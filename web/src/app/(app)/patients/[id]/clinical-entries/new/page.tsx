import { notFound, redirect } from "next/navigation";
import { ClinicalEntryForm } from "@/components/clinical-entries/clinical-entry-form";
import { ApiError, apiFetch } from "@/lib/api";
import {
  createClinicalEntryAction,
  discardClinicalEntryDraftAction,
  finalizeClinicalEntryDraftAction,
  getReferringDoctorSuggestions,
  saveClinicalEntryDraftAction,
} from "@/lib/actions/clinical-entries";
import { getClinicConsultationConfig } from "@/lib/clinic-consultation-template";
import { visibleFields } from "@/lib/consultation-template";
import { getCurrentUser } from "@/lib/auth";
import { getLastVisit } from "@/lib/last-visit";
import { LastVisitSummary } from "@/components/clinical-entries/last-visit-summary";
import { decodeJwtClaims } from "@/lib/jwt";
import { getSessionToken } from "@/lib/session";
import { getResponsibleField } from "@/lib/responsible-options";
import { getPatientClinicalSummary } from "@/lib/patient-clinical-summary-server";
import { PatientClinicalHeader } from "@/components/patients/patient-clinical-header";
import type { Patient } from "@/lib/types";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";

export default async function NewClinicalEntryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Recepción no crea consultas (la API le devuelve 403), pero entrando por
  // la URL veía el formulario entero y el autoguardado del borrador fallaba
  // sin explicación. Se la devuelve a la ficha.
  const me = await getCurrentUser();
  if (me.role === "recepcion") {
    redirect(`/patients/${id}`);
  }

  let patient: Patient;
  try {
    patient = await apiFetch<Patient>(`/patients/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      notFound();
    }
    throw err;
  }

  const boundAction = createClinicalEntryAction.bind(null, id);
  // Para saber si quien escribe es el responsable elegido (firma solo él).
  // Leído del JWT sin verificar: solo decide qué se muestra; la API lo exige.
  const meId = decodeJwtClaims(await getSessionToken())?.sub ?? null;
  const [responsible, clinicalSummary, lastVisit] = await Promise.all([
    getResponsibleField(id),
    getPatientClinicalSummary(patient),
    getLastVisit(id),
  ]);
  const { template, fields: enabledFields } =
    await getClinicConsultationConfig();
  const suggestions = visibleFields(
    template,
    undefined,
    enabledFields,
  ).includes("referringDoctor")
    ? await getReferringDoctorSuggestions()
    : [];

  return (
    <div className="space-y-4">
      {/* El nombre, en la cabecera fija de debajo. */}
      <PageHeader title="Nueva consulta" />
      {/* Fija arriba mientras se escribe: alergias, medicación y
          antecedentes siempre a la vista. */}
      <PatientClinicalHeader
        summary={clinicalSummary}
        patientId={id}
        className="sticky top-0 z-20 md:top-2"
      />
      {lastVisit && <LastVisitSummary entry={lastVisit} template={template} />}
      {/* Mientras se escribe, el alta se guarda como borrador en el servidor:
          aparece en la ficha del paciente con la etiqueta "Borrador" para
          seguir desde cualquier ordenador. Al firmarlo se convierte en la
          consulta (finalize); sin borrador previo se crea directamente. */}
      {/* overflow-visible: con el recorte de Card, los menús del editor
          se cortarían. */}
      <Card className="overflow-visible">
        <CardContent>
          <ClinicalEntryForm
            template={template}
            enabledFields={enabledFields}
            referringDoctorSuggestions={suggestions}
            action={boundAction}
            draftKey={`clinical-entry-draft:new:${id}`}
            attachmentsPatientId={id}
            cancelHref={`/patients/${id}`}
            exitHref={`/patients/${id}`}
            responsible={responsible}
            signing={{ currentUserId: meId }}
            patientAllergies={clinicalSummary}
            serverDraft={{
              save: saveClinicalEntryDraftAction.bind(null, id),
              finalize: finalizeClinicalEntryDraftAction.bind(null, id),
              discard: discardClinicalEntryDraftAction.bind(null, id),
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
