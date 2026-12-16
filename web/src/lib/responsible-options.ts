import type { ResponsibleField } from "@/components/clinical-entries/clinical-entry-form";
import { apiFetch } from "@/lib/api";
import { withHonorific } from "@/lib/doctor-name";
import type { Honorific } from "@/lib/types";

interface ResponsibleOptionsResponse {
  practitionerId: string | null;
  source: "cita" | "usuario" | null;
  options: {
    id: string;
    firstName: string;
    lastName: string;
    honorific: Honorific;
  }[];
}

// Datos del selector «Profesional responsable» del formulario de consulta:
// quién pasa consulta en la clínica y a quién dejar elegido (el de la cita del
// paciente en ese día, o el usuario si pasa consulta). La regla vive en la API
// (ClinicalEntryPractitionerService), que la vuelve a aplicar al guardar.
export async function getResponsibleField(
  patientId: string,
  visitDateIso?: string,
): Promise<ResponsibleField> {
  const query = visitDateIso
    ? `?visitDate=${encodeURIComponent(visitDateIso)}`
    : "";
  const res = await apiFetch<ResponsibleOptionsResponse>(
    `/patients/${patientId}/clinical-entries/responsible-options${query}`,
  );
  return {
    options: res.options.map((o) => ({
      id: o.id,
      label: withHonorific(`${o.firstName} ${o.lastName}`, o.honorific),
    })),
    defaultId: res.practitionerId,
    source: res.source,
  };
}
