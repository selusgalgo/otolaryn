"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { apiFetch, ApiError, isSessionEnded } from "@/lib/api";
import { clinicDateTimeLocalToUtcIso } from "@/lib/clinic-time";
import type {
  ClinicalEntry,
  ClinicalEntryAddendum,
  ClinicalEntryReassignment,
} from "@/lib/types";

export interface ClinicalEntryFormState {
  error?: string;
  // Guardado correcto (ClinicalEntryForm llama a onSuccess). Firmar y crear
  // traen además redirectTo.
  success?: boolean;
  // Distingue "la sesión caducó mientras escribías" de cualquier otro
  // fallo (validación, red, etc.) — el formulario usa esto para mostrar
  // un aviso específico con un botón directo a volver a iniciar sesión,
  // en vez del error genérico de abajo. Ver ClinicalEntryForm.
  sessionExpired?: boolean;
  // Solo en el alta: a dónde ir tras crear la consulta. Antes la acción hacía
  // redirect() y el formulario nunca llegaba a saber que el guardado había
  // ido bien, así que el borrador autoguardado se quedaba y reaparecía en la
  // siguiente consulta del paciente. Ahora navega el cliente, tras borrarlo.
  redirectTo?: string;
}

// Un 401 del backend aquí nunca es "contraseña incorrecta" (eso solo pasa en
// /auth/login), pero tampoco es siempre "la sesión caducó": la API distingue
// con `code` el JWT caducado de un dispositivo bloqueado o una cuenta
// desactivada, donde volver a entrar no arregla nada. Sin `code` (una API
// anterior a esa distinción) se sigue tratando como sesión caducada.
// Centralizado porque las dos acciones de abajo necesitan el mismo trato.
function clinicalEntryErrorState(err: unknown): ClinicalEntryFormState {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      if (isSessionEnded(err) || err.code === undefined) {
        return { error: "Tu sesión ha caducado.", sessionExpired: true };
      }
      if (err.code === "ACCOUNT_DISABLED") {
        return {
          error:
            "Tu cuenta está desactivada. Contacta con el administrador de la clínica.",
        };
      }
      return { error: err.message };
    }
    return { error: err.message };
  }
  return { error: "No se pudo guardar." };
}

// Cuerpo de alta de una consulta a partir del formulario: los campos vacíos se
// omiten (en el alta "vacío" es "nada que guardar todavía", a diferencia de la
// edición). Lo comparten crear una consulta y firmar un borrador.
// Todos los campos opcionales de una consulta. El formulario solo pinta los
// de la plantilla de la clínica (más los que ya tengan datos — ver
// visibleFields en lib/consultation-template.ts), así que un campo puede no
// venir en el FormData.
const OPTIONAL_FIELDS = [
  "examinationFindings",
  "evolution",
  "diagnosis",
  "treatment",
  "report",
  "followUpNotes",
  "referringDoctor",
] as const;

function entryBodyFromForm(formData: FormData) {
  const visitDate = String(formData.get("visitDate") ?? "").trim();
  const body: Record<string, string> = {
    chiefComplaint: String(formData.get("chiefComplaint") ?? "").trim(),
  };
  const visitInstant = clinicDateTimeLocalToUtcIso(visitDate);
  if (visitInstant) body.visitDate = visitInstant;
  // Profesional responsable (solo viene en el alta y en el borrador).
  const practitionerId = String(formData.get("practitionerId") ?? "").trim();
  if (practitionerId) body.practitionerId = practitionerId;
  for (const field of OPTIONAL_FIELDS) {
    const value = String(formData.get(field) ?? "").trim();
    if (value) body[field] = value;
  }
  return body;
}

export async function createClinicalEntryAction(
  patientId: string,
  _prevState: ClinicalEntryFormState,
  formData: FormData,
): Promise<ClinicalEntryFormState> {
  const body = entryBodyFromForm(formData);

  let entry: ClinicalEntry;
  try {
    entry = await apiFetch<ClinicalEntry>(
      `/patients/${patientId}/clinical-entries`,
      {
        method: "POST",
        body,
      },
    );
  } catch (err) {
    return clinicalEntryErrorState(err);
  }

  revalidatePath(`/patients/${patientId}`);
  return {
    success: true,
    redirectTo: `/patients/${patientId}/clinical-entries/${entry.id}?firmada=1`,
  };
}

// Sugerencias para "Profesional que lo envía" (nombres ya usados en la clínica).
// Un fallo aquí no debe impedir escribir la consulta: sin sugerencias, el
// campo sigue siendo texto libre.
export async function getReferringDoctorSuggestions(): Promise<string[]> {
  try {
    return await apiFetch<string[]>("/clinical-entries/referring-doctors");
  } catch {
    return [];
  }
}

// ---- Borradores en el servidor (solo altas) -------------------------------
// Un borrador aparece en la ficha del paciente con la etiqueta "Borrador" para
// seguir desde cualquier ordenador; solo lo ven su autor y los administradores
// y, con contenido, no caduca (sale en Inicio hasta que se firma). Editar una consulta ya firmada no
// usa borradores en el servidor (ver ClinicalEntryForm).

export interface DraftValues {
  visitDate: string;
  chiefComplaint: string;
  examinationFindings: string;
  diagnosis: string;
  treatment: string;
  followUpNotes: string;
  evolution: string;
  report: string;
  referringDoctor: string;
  // Profesional responsable elegido; puede faltar mientras se escribe.
  practitionerId?: string;
}

export interface DraftSaveResult {
  id?: string;
  savedAt?: string;
  error?: string;
  // La sesión caducó mientras se autoguardaba: el borrador local sigue siendo
  // la red de seguridad (ver ClinicalEntryForm).
  sessionExpired?: boolean;
}

// Crea el borrador la primera vez (draftId null) y lo actualiza después. Se
// llama desde el autoguardado del formulario, no desde un <form>, así que
// devuelve el resultado en vez de redirigir y no revalida la página: la ficha
// del paciente es dinámica y se vuelve a pedir al navegar a ella.
export async function saveClinicalEntryDraftAction(
  patientId: string,
  draftId: string | null,
  values: DraftValues,
): Promise<DraftSaveResult> {
  const visitInstant = clinicDateTimeLocalToUtcIso(values.visitDate);
  const body = {
    ...(visitInstant ? { visitDate: visitInstant } : {}),
    chiefComplaint: values.chiefComplaint,
    examinationFindings: values.examinationFindings,
    diagnosis: values.diagnosis,
    treatment: values.treatment,
    followUpNotes: values.followUpNotes,
    evolution: values.evolution,
    report: values.report,
    referringDoctor: values.referringDoctor,
    ...(values.practitionerId ? { practitionerId: values.practitionerId } : {}),
  };
  try {
    const draft = draftId
      ? await apiFetch<ClinicalEntry>(`/clinical-entry-drafts/${draftId}`, {
          method: "PATCH",
          body,
        })
      : await apiFetch<ClinicalEntry>(
          `/patients/${patientId}/clinical-entry-drafts`,
          {
            method: "POST",
            body,
          },
        );
    return { id: draft.id, savedAt: new Date().toISOString() };
  } catch (err) {
    if (err instanceof ApiError) {
      if (
        err.status === 401 &&
        (isSessionEnded(err) || err.code === undefined)
      ) {
        return { error: "Tu sesión ha caducado.", sessionExpired: true };
      }
      if (err.status === 404) {
        return { error: "Este borrador ya no existe (caducó o se descartó)." };
      }
      return { error: err.message };
    }
    return { error: "No se pudo guardar el borrador." };
  }
}

// Firma el borrador: pasa a ser una consulta de la historia clínica con los
// valores del formulario (aquí sí se exige el motivo de consulta).
export async function finalizeClinicalEntryDraftAction(
  patientId: string,
  draftId: string,
  _prevState: ClinicalEntryFormState,
  formData: FormData,
): Promise<ClinicalEntryFormState> {
  try {
    await apiFetch<ClinicalEntry>(
      `/clinical-entry-drafts/${draftId}/finalize`,
      {
        method: "POST",
        body: entryBodyFromForm(formData),
      },
    );
  } catch (err) {
    return clinicalEntryErrorState(err);
  }

  // Sin revalidatePath: revalidar aquí hace que Next devuelva ya pintada la
  // página del borrador (ahora cerrada), el formulario se desmonta antes de
  // navegar y se pierde el «?firmada=1» que ofrece la próxima cita. La
  // navegación del formulario vuelve a pedir la página al servidor.
  return {
    success: true,
    redirectTo: `/patients/${patientId}/clinical-entries/${draftId}?firmada=1`,
  };
}

// Borrado real del borrador (no es historia clínica). Lo pueden hacer su autor
// y un administrador.
export async function discardClinicalEntryDraftAction(
  patientId: string,
  draftId: string,
): Promise<{ error?: string }> {
  try {
    await apiFetch(`/clinical-entry-drafts/${draftId}`, { method: "DELETE" });
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudo descartar el borrador.",
    };
  }
  revalidatePath(`/patients/${patientId}`);
  return {};
}

// ---- Registro de accesos: consulta abierta en el panel de la ficha ---------
// El panel pinta la consulta con los datos que la ficha ya trae, sin pedirla
// aparte, así que abrirla no pasaba por la API y no quedaba en el registro de
// accesos. Al abrirla se pide aquí: la API comprueba que el usuario puede
// verla y lo apunta (como al abrir su página). Lo que se ve no depende de esto.
export async function recordConsultaOpenedAction(
  entryId: string,
): Promise<void> {
  try {
    await apiFetch<ClinicalEntry>(
      `/clinical-entries/${encodeURIComponent(entryId)}`,
    );
  } catch (err) {
    console.error("No se pudo apuntar la apertura de la consulta", err);
  }
}

// ---- Consultas cerradas: adendas (fase 2) ---------------------------------
// Una consulta firmada o anterior a la firma no se edita: los cambios se
// añaden como adenda, con autor, fecha y motivo. Las añaden profesionales y
// administradores (también sin «Pasa consulta»); Recepción no (403).

export async function listClinicalEntryAddendaAction(
  entryId: string,
): Promise<{ addenda?: ClinicalEntryAddendum[]; error?: string }> {
  try {
    return {
      addenda: await apiFetch<ClinicalEntryAddendum[]>(
        `/clinical-entries/${encodeURIComponent(entryId)}/addenda`,
      ),
    };
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudieron cargar las adendas.",
    };
  }
}

export interface AddendumFormState {
  error?: string;
  sessionExpired?: boolean;
  addendum?: ClinicalEntryAddendum;
}

export async function addClinicalEntryAddendumAction(
  patientId: string,
  entryId: string,
  _prevState: AddendumFormState,
  formData: FormData,
): Promise<AddendumFormState> {
  const reason = String(formData.get("reason") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  if (!reason) return { error: "Indica el motivo de la adenda." };
  if (!content) return { error: "Escribe el contenido de la adenda." };
  let addendum: ClinicalEntryAddendum;
  try {
    addendum = await apiFetch<ClinicalEntryAddendum>(
      `/clinical-entries/${encodeURIComponent(entryId)}/addenda`,
      { method: "POST", body: { reason, content } },
    );
  } catch (err) {
    return clinicalEntryErrorState(err);
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/clinical-entries/${entryId}`);
  return { addendum };
}

// ---- Borradores: reasignar (fase 2) ---------------------------------------
// Solo un administrador, con motivo; queda registrado quién, cuándo y por
// qué. Firma después el nuevo responsable.

export async function listClinicalEntryReassignmentsAction(
  entryId: string,
): Promise<ClinicalEntryReassignment[]> {
  try {
    return await apiFetch<ClinicalEntryReassignment[]>(
      `/clinical-entries/${encodeURIComponent(entryId)}/reassignments`,
    );
  } catch {
    return [];
  }
}

export interface ReassignFormState {
  error?: string;
  sessionExpired?: boolean;
  success?: boolean;
}

export async function reassignClinicalEntryAction(
  patientId: string,
  entryId: string,
  _prevState: ReassignFormState,
  formData: FormData,
): Promise<ReassignFormState> {
  const practitionerId = String(formData.get("practitionerId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!practitionerId) return { error: "Elige el nuevo profesional." };
  if (!reason) return { error: "Indica el motivo de la reasignación." };
  try {
    await apiFetch(
      `/clinical-entries/${encodeURIComponent(entryId)}/reassign`,
      {
        method: "POST",
        body: { practitionerId, reason },
      },
    );
  } catch (err) {
    return clinicalEntryErrorState(err);
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/clinical-entries/${entryId}`);
  return { success: true };
}

// ---- «Iniciar consulta» desde una cita (fase 2) ---------------------------
// Abre la consulta de esa cita si ya la hay (su borrador, o la firmada) o
// empieza un borrador con el profesional de la cita y el motivo sacado de
// sus notas. Solo admin y profesional (la API responde 403 a Recepción).

export async function startConsultationFromAppointmentAction(
  appointmentId: string,
): Promise<{ error?: string }> {
  let entry: ClinicalEntry;
  try {
    entry = await apiFetch<ClinicalEntry>(
      `/appointments/${encodeURIComponent(appointmentId)}/consultation`,
      { method: "POST" },
    );
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudo iniciar la consulta.",
    };
  }
  revalidatePath(`/patients/${entry.patientId}`);
  // La cita de hoy pasa a «En consulta» (la API): que se vea al volver.
  revalidatePath("/dashboard");
  revalidatePath("/appointments");
  revalidatePath(`/appointments/${appointmentId}`);
  redirect(`/patients/${entry.patientId}/clinical-entries/${entry.id}`);
}
