import { notFound, redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { FirstRecordForm } from "@/components/patients/first-record-form";
import { ApiError, apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getInsuranceOptions } from "@/lib/insurance";
import type { AntecedenteType, Patient, PatientAntecedente } from "@/lib/types";

// «Completar primera ficha» (fase 3): datos, alergias, medicación,
// antecedentes y resumen clínico con un único guardado. Solo profesionales y
// administradores, como los antecedentes; la API lo impone (403 a
// recepción) y aquí recepción vuelve a la ficha.
export default async function FirstRecordPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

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

  const [types, marked, insuranceOptions] = await Promise.all([
    apiFetch<AntecedenteType[]>("/antecedente-types"),
    apiFetch<PatientAntecedente[]>(`/patients/${id}/antecedentes`),
    getInsuranceOptions(),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Completar primera ficha"
        description={`${patient.firstName} ${patient.lastName}`}
        back={{ href: `/patients/${id}`, label: "Volver a la ficha" }}
      />
      {/* overflow-visible: con el recorte de Card, el pie no se quedaría fijo. */}
      <Card className="overflow-visible">
        <CardContent>
          <FirstRecordForm
            patient={patient}
            insuranceOptions={insuranceOptions}
            types={types}
            initialMarked={marked}
          />
        </CardContent>
      </Card>
    </div>
  );
}
