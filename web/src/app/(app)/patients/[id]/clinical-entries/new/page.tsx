import { notFound, redirect } from "next/navigation";
import { ClinicalEntryForm } from "@/components/clinical-entries/clinical-entry-form";
import { ApiError, apiFetch } from "@/lib/api";
import {
  createClinicalEntryAction,
  finalizeClinicalEntryDraftAction,
  getReferringDoctorSuggestions,
  saveClinicalEntryDraftAction,
} from "@/lib/actions/clinical-entries";
import { getClinicConsultationConfig } from "@/lib/clinic-consultation-template";
import { visibleFields } from "@/lib/consultation-template";
import { getCurrentUser } from "@/lib/auth";
import type { Patient } from "@/lib/types";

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
      <div>
        <h1 className="text-2xl font-bold">
          Nueva entrada de historia clínica
        </h1>
        <p className="text-sm text-muted-foreground">
          {patient.firstName} {patient.lastName}
        </p>
      </div>
      {/* Mientras se escribe, el alta se guarda como borrador en el servidor:
          aparece en la ficha del paciente con la etiqueta "Borrador" para
          seguir desde cualquier ordenador. Al firmarlo se convierte en la
          consulta (finalize); sin borrador previo se crea directamente. */}
      <ClinicalEntryForm
        template={template}
        enabledFields={enabledFields}
        referringDoctorSuggestions={suggestions}
        action={boundAction}
        draftKey={`clinical-entry-draft:new:${id}`}
        attachmentsPatientId={id}
        serverDraft={{
          save: saveClinicalEntryDraftAction.bind(null, id),
          finalize: finalizeClinicalEntryDraftAction.bind(null, id),
        }}
      />
    </div>
  );
}
