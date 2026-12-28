"use server";

import { revalidatePath } from "next/cache";
import { apiFetch, apiFetchMultipart, ApiError } from "@/lib/api";
import { mapFormError } from "@/lib/form-errors";
import {
  getInsuranceOptions,
  withInsuranceNames,
  type InsuranceOption,
} from "@/lib/insurance";
import type { Patient } from "@/lib/types";

export interface PatientFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  success?: boolean;
  // El que se acaba de dar de alta, para abrir su ficha.
  patientId?: string;
}

function patientFormError(
  message: string,
  prefix?: string,
): Pick<PatientFormState, "error" | "fieldErrors"> {
  const mapped = mapFormError(
    message,
    {
      firstName: ["nombre"],
      lastName: ["apellidos"],
      documentId: ["documento", "número de documento", "numero de documento"],
      dateOfBirth: ["fecha de nacimiento"],
      // Antes que «teléfono», que también lo contiene.
      phone2: ["teléfono 2"],
      phone: ["teléfono", "telefono"],
      email: ["correo electrónico", "correo electronico"],
      notes: ["notas"],
    },
    { documentId: /documento/i },
    {
      firstName: "Nombre",
      lastName: "Apellidos",
      documentId: "Documento",
      dateOfBirth: "Fecha de nacimiento",
      phone2: "Teléfono 2",
      phone: "Teléfono",
      email: "Email",
      notes: "Resumen clínico",
    },
  );
  return {
    ...(mapped.fieldErrors ? { fieldErrors: mapped.fieldErrors } : {}),
    ...(mapped.formError
      ? { error: prefix ? `${prefix}: ${mapped.formError}` : mapped.formError }
      : {}),
  };
}

function patientPayloadFromFormData(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "").trim();
  const phone2 = String(formData.get("phone2") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const province = String(formData.get("province") ?? "").trim();
  const postalCode = String(formData.get("postalCode") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const profession = String(formData.get("profession") ?? "").trim();
  const insuranceEntityId = String(
    formData.get("insuranceEntityId") ?? "",
  ).trim();
  const insuranceNumber = String(formData.get("insuranceNumber") ?? "").trim();
  const gender = String(formData.get("gender") ?? "").trim();
  const firstConsultationOverride = String(
    formData.get("firstConsultationOverride") ?? "",
  ).trim();

  return {
    // Trimmed here too so the UI doesn't round-trip to the API just to
    // find out a stray space made "00000002B" look new. The API also
    // trims (it's the guarantee that actually holds for every client),
    // this is just to avoid a needless request.
    firstName: String(formData.get("firstName") ?? "").trim(),
    lastName: String(formData.get("lastName") ?? "").trim(),
    // undefined (no ""), para que quede fuera del JSON: en una edición
    // significa "no tocar" — un paciente importado sin fecha o sin teléfono
    // se puede editar sin inventarlos. En un alta el backend sigue
    // rechazando su falta (CreatePatientDto los exige).
    dateOfBirth: String(formData.get("dateOfBirth") ?? "") || undefined,
    phone: String(formData.get("phone") ?? "").trim() || undefined,
    // Documento (and every other optional field below) sends an explicit
    // null when blank, not just an omitted key — updatePatientAction uses
    // this same payload for PATCH, and omitting the key there means
    // "leave it as it was", not "clear it": a DNI once set could never be
    // erased back to blank from the ficha. @IsOptional() on the backend
    // DTO already skips validation on null the same way it does on
    // undefined, so this changes nothing about what create() accepts.
    documentId: documentId || null,
    phone2: phone2 || null,
    email: email || null,
    address: address || null,
    city: city || null,
    province: province || null,
    postalCode: postalCode || null,
    // Historia clínica solo si el formulario la pinta (alta y edición desde
    // el listado): la ficha la edita en su propia tarjeta y su formulario
    // de "Editar" no lleva el campo, así que mandar null ahí la borraba.
    ...(formData.has("notes") ? { notes: notes || null } : {}),
    profession: profession || null,
    insuranceEntityId: insuranceEntityId || null,
    insuranceNumber: insuranceNumber || null,
    gender: gender || null,
    // Solo si el formulario la pinta («Datos del paciente» de la ficha): el
    // de alta y el de edición del listado no la llevan, y mandar null ahí
    // borraba la fecha puesta a mano.
    ...(formData.has("firstConsultationOverride")
      ? { firstConsultationOverride: firstConsultationOverride || null }
      : {}),
    // Titular/parentesco solo si el formulario los pinta (la ficha): el
    // formulario de alta no los tiene, y mandar null ahí no debe borrar un
    // vínculo existente.
    // Alergias/medicación solo si el formulario los pinta (el alta): la
    // ficha los edita en sus propios bloques y guardar los datos del
    // paciente no debe borrarlos.
    ...(formData.has("drugAllergies")
      ? {
          drugAllergies:
            String(formData.get("drugAllergies") ?? "").trim() || null,
          currentMedications:
            String(formData.get("currentMedications") ?? "").trim() || null,
        }
      : {}),
    ...(formData.has("holderPatientId")
      ? {
          holderPatientId:
            String(formData.get("holderPatientId") ?? "").trim() || null,
          holderRelationship:
            String(formData.get("holderRelationship") ?? "").trim() || null,
        }
      : {}),
  };
}

// Both actions below back modal forms (creation from the patients list,
// editing from the patient's own detail page) — they revalidate and
// report success instead of redirecting, so the dialog can just close
// itself and let the page underneath refresh in place.
export async function createPatientAction(
  _prevState: PatientFormState,
  formData: FormData,
): Promise<PatientFormState> {
  const patient = patientPayloadFromFormData(formData);
  let created: Patient;
  try {
    created = await apiFetch<Patient>("/patients", {
      method: "POST",
      body: {
        ...patient,
        // Con alergias escritas la API ya las da por «registradas».
        ...(!patient.drugAllergies && formData.get("noKnownAllergies") === "on"
          ? { drugAllergiesStatus: "sin_alergias" }
          : {}),
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return patientFormError(err.message);
    }
    return { error: "No se pudo crear el paciente." };
  }

  revalidatePath("/patients");
  return { success: true, patientId: created.id };
}

export async function updatePatientAction(
  id: string,
  _prevState: PatientFormState,
  formData: FormData,
): Promise<PatientFormState> {
  try {
    await apiFetch<Patient>(`/patients/${id}`, {
      method: "PATCH",
      body: patientPayloadFromFormData(formData),
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return patientFormError(err.message);
    }
    return { error: "No se pudo actualizar el paciente." };
  }

  revalidatePath("/patients");
  revalidatePath(`/patients/${id}`);
  return { success: true };
}

export interface FirstRecordAntecedente {
  antecedenteTypeId: string;
  detalle?: string;
}

function parseAntecedentes(raw: FormDataEntryValue | null) {
  const parsed: unknown = JSON.parse(String(raw ?? "[]"));
  if (!Array.isArray(parsed)) throw new Error("antecedentes");
  return parsed.map((item: FirstRecordAntecedente) => ({
    antecedenteTypeId: String(item.antecedenteTypeId),
    ...(item.detalle?.trim() ? { detalle: item.detalle.trim() } : {}),
  }));
}

// «Completar primera ficha»: los datos del paciente, alergias (texto o
// «Sin alergias conocidas»), medicación, resumen clínico y todos los
// antecedentes, con un único guardado (PUT /patients/:id/first-record, todo
// o nada). Los antecedentes llegan como JSON en un campo oculto.
export async function completeFirstRecordAction(
  id: string,
  _prevState: PatientFormState,
  formData: FormData,
): Promise<PatientFormState> {
  let antecedentes: FirstRecordAntecedente[];
  try {
    antecedentes = parseAntecedentes(formData.get("antecedentes"));
  } catch {
    return { error: "No se pudieron leer los antecedentes." };
  }
  const patient = patientPayloadFromFormData(formData);
  // Con texto de alergias la API las da por «registradas»; sin texto, la
  // casilla decide entre «Sin alergias conocidas» y «Sin preguntar».
  const drugAllergiesStatus = patient.drugAllergies
    ? undefined
    : formData.get("noKnownAllergies") === "on"
      ? "sin_alergias"
      : "sin_preguntar";
  try {
    await apiFetch(`/patients/${id}/first-record`, {
      method: "PUT",
      body: {
        patient: {
          ...patient,
          ...(drugAllergiesStatus ? { drugAllergiesStatus } : {}),
        },
        antecedentes,
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return patientFormError(err.message);
    }
    return { error: "No se pudo guardar la primera ficha." };
  }
  revalidatePath(`/patients/${id}`);
  return { success: true };
}

export type PatientTextField = "drugAllergies" | "currentMedications";

// Guarda un solo campo de texto libre de la ficha (alergias medicamentosas,
// medicación actual) sin tocar el resto, como updatePatientNotesAction.
export async function updatePatientTextFieldAction(
  id: string,
  field: PatientTextField,
  _prevState: PatientFormState,
  formData: FormData,
): Promise<PatientFormState> {
  if (field !== "drugAllergies" && field !== "currentMedications") {
    return { error: "Campo no válido." };
  }
  const value = String(formData.get("value") ?? "").trim();
  try {
    await apiFetch<Patient>(`/patients/${id}`, {
      method: "PATCH",
      body: { [field]: value || null },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo guardar." };
  }
  revalidatePath(`/patients/${id}`);
  return { success: true };
}

// Anotar la primera alergia desde la consulta, donde constaba «Sin preguntar».
// Guardar sustituye el texto entero, y mientras se escribía la consulta otra
// persona pudo anotar otra: se mira antes para no borrarla.
export async function recordDrugAllergiesAction(
  id: string,
  text: string,
): Promise<PatientFormState> {
  const value = String(text ?? "").trim();
  if (!value) return { error: "Escribe a qué tiene alergia." };
  try {
    const patient = await apiFetch<Patient>(`/patients/${id}`);
    const known = patient.drugAllergies?.trim();
    if (known) {
      return {
        error: `En la ficha ya consta: «${known}». Añádelo allí para que queden las dos.`,
      };
    }
    await apiFetch<Patient>(`/patients/${id}`, {
      method: "PATCH",
      body: { drugAllergies: value },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo guardar." };
  }
  revalidatePath(`/patients/${id}`);
  return { success: true };
}

// «Sin alergias conocidas» (queda la fecha y quién lo marcó) o vuelta a «Sin
// preguntar» desde la tarjeta de alergias de la ficha. La API rechaza marcar
// «Sin alergias conocidas» si hay alergias escritas.
export async function setDrugAllergiesStatusAction(
  id: string,
  status: "sin_alergias" | "sin_preguntar",
  _prevState: PatientFormState,
): Promise<PatientFormState> {
  if (status !== "sin_alergias" && status !== "sin_preguntar") {
    return { error: "Estado no válido." };
  }
  try {
    await apiFetch<Patient>(`/patients/${id}`, {
      method: "PATCH",
      body: { drugAllergiesStatus: status },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo guardar." };
  }
  revalidatePath(`/patients/${id}`);
  return { success: true };
}

// Standalone action for the Notas card on the patient detail page — a
// plain patientPayloadFromFormData().notes would also send whatever the
// FormData happens to be missing (firstName, dateOfBirth, ...) as empty
// strings and overwrite the rest of the patient, since that helper is
// built for a full patient form. This sends only what changed.
export async function updatePatientNotesAction(
  id: string,
  _prevState: PatientFormState,
  formData: FormData,
): Promise<PatientFormState> {
  const notes = String(formData.get("notes") ?? "").trim();
  try {
    await apiFetch<Patient>(`/patients/${id}`, {
      method: "PATCH",
      body: { notes },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return patientFormError(err.message);
    }
    return { error: "No se pudieron guardar las notas." };
  }

  revalidatePath(`/patients/${id}`);
  return { success: true };
}

export interface ArchivePatientState {
  error?: string;
  success?: boolean;
}

// "Dar de baja"/soft-delete, never a real delete — the clinical history
// has to be kept for years. Called from a row menu on the patients list;
// revalidates and stays put instead of redirecting, since the list may be
// showing a page or search filter worth keeping.
export async function archivePatientAction(
  id: string,
): Promise<ArchivePatientState> {
  try {
    await apiFetch(`/patients/${id}`, { method: "DELETE" });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo archivar el paciente." };
  }
  revalidatePath("/patients");
  return { success: true };
}

export interface BulkDeletePatientsResult {
  deleted: number;
  skipped: { id: string; reason: string }[];
}

export interface BulkDeletePatientsState {
  error?: string;
  result?: BulkDeletePatientsResult;
}

// Runs from the list itself (PatientsTable), which needs to stay put and show how many
// of the selection actually went through, since "some ids skipped" is a
// real outcome (someone else already discharged one, a profesional
// selected a patient outside their own visibility) and not just success
// or failure.
export async function bulkDeletePatientsAction(
  ids: string[],
): Promise<BulkDeletePatientsState> {
  try {
    const result = await apiFetch<BulkDeletePatientsResult>(
      "/patients/bulk-delete",
      {
        method: "POST",
        body: { ids },
      },
    );
    revalidatePath("/patients");
    return { result };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo completar la baja masiva." };
  }
}

// Mirrors ImportJobProgress on the backend (see ImportJobsService) — a
// bulk import runs as a job processed in bounded batches, not inside one
// request, so a large legacy file doesn't blow through the request
// timeout. `status: "completed"` is the signal to stop polling.
export interface ImportJobProgress {
  jobId: string;
  status: "running" | "completed";
  totalRows: number;
  processedRows: number;
  created: number;
  skipped: { row: number; reason: string }[];
}

export interface StartImportPatientsState {
  error?: string;
  progress?: ImportJobProgress;
}

// field -> the file's own header text, e.g. { legacyId: "NUMHISTORIA" }.
// insuranceEntityName/antecedentes aren't plain fields — they need
// resolution (name/value -> id) on the backend, not a straight copy, so
// they're modeled separately from the Partial<Record<...>> below (mirrors
// FieldMapping in patients-csv.util.ts).
export type ColumnMapping = Partial<
  Record<
    | "firstName"
    | "lastName"
    | "documentId"
    | "dateOfBirth"
    | "gender"
    | "phone"
    | "phone2"
    | "email"
    | "address"
    | "city"
    | "province"
    | "postalCode"
    | "notes"
    | "profession"
    | "drugAllergies"
    | "currentMedications"
    | "insuranceNumber"
    | "legacyId"
    | "firstConsultationOverride",
    string
  >
> & {
  insuranceEntityName?: string;
  // antecedenteTypeId -> the file's own column header for that antecedente.
  // Value is string | undefined (not a plain Record<string,string>) so a
  // cleared select can set a key to undefined instead of needing its own
  // delete — JSON.stringify drops undefined values when this is actually
  // sent, same as every other optional field here.
  antecedentes?: Record<string, string | undefined>;
};

export interface ImportPreview {
  headers: string[];
  sampleRows: Record<string, string>[];
  suggestedMapping: ColumnMapping;
}

export interface PreviewPatientsImportState {
  error?: string;
  preview?: ImportPreview;
}

// Step 1 of the import wizard: reads the file's real columns and a few
// sample rows without importing anything, so the dialog can show a mapping
// step before any patient is actually created. Called imperatively (like
// searchPatientsAction below) whenever a file is dropped/picked, not tied
// to useActionState — there's no <form> submission at this point yet.
export async function previewPatientsImportAction(
  formData: FormData,
): Promise<PreviewPatientsImportState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecciona un fichero." };
  }

  const upstream = new FormData();
  upstream.set("file", file, file.name);

  try {
    const preview = await apiFetchMultipart<ImportPreview>(
      "/patients/import/preview",
      upstream,
    );
    return { preview };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo leer el fichero." };
  }
}

// Step 2a: kicks off the import job and returns right away with its
// jobId/totalRows — it does not wait for any row to actually be created.
// Called imperatively (like previewPatientsImportAction above), not tied
// to useActionState: the dialog needs to start polling continueImportJobAction
// the moment this resolves, which a form-submission-shaped action isn't a
// good fit for.
export async function startImportPatientsAction(
  file: File,
  mapping: ColumnMapping,
): Promise<StartImportPatientsState> {
  const upstream = new FormData();
  upstream.set("file", file, file.name);
  upstream.set("mapping", JSON.stringify(mapping));

  try {
    const progress = await apiFetchMultipart<ImportJobProgress>(
      "/patients/import",
      upstream,
    );
    return { progress };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo importar el fichero." };
  }
}

// Step 2b: advances the job by one batch — the dialog calls this in a
// loop until `progress.status === "completed"`, updating its progress bar
// after each call. revalidatePath only fires once the job is actually
// done, not on every intermediate batch.
export async function continueImportJobAction(
  jobId: string,
): Promise<StartImportPatientsState> {
  try {
    const progress = await apiFetch<ImportJobProgress>(
      `/patients/import/${jobId}/continue`,
      {
        method: "POST",
      },
    );
    if (progress.status === "completed") {
      revalidatePath("/patients");
    }
    return { progress };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo continuar la importación." };
  }
}

// Mirrors UpdateFieldMapping in patients-csv.util.ts — the "update patients"
// mode locates an already-existing patient by Nº de historia and overwrites
// only the fields it has a column mapped for (a non-empty cell replaces the
// stored value; an empty cell never clears anything).
export type UpdateColumnMapping = Partial<
  Record<
    | "documentId"
    | "dateOfBirth"
    | "gender"
    | "phone"
    | "phone2"
    | "email"
    | "address"
    | "city"
    | "province"
    | "postalCode"
    | "profession"
    | "drugAllergies"
    | "currentMedications"
    | "insuranceNumber",
    string
  >
> & {
  legacyId?: string;
  firstConsultationOverride?: string;
  notes?: string;
  insuranceEntityName?: string;
  antecedentes?: Record<string, string | undefined>;
};

export interface UpdateImportPreview {
  headers: string[];
  sampleRows: Record<string, string>[];
  suggestedMapping: UpdateColumnMapping;
}

export interface PreviewPatientsUpdateState {
  error?: string;
  preview?: UpdateImportPreview;
}

export async function previewPatientsUpdateAction(
  formData: FormData,
): Promise<PreviewPatientsUpdateState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecciona un fichero." };
  }

  const upstream = new FormData();
  upstream.set("file", file, file.name);

  try {
    const preview = await apiFetchMultipart<UpdateImportPreview>(
      "/patients/import-update/preview",
      upstream,
    );
    return { preview };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo leer el fichero." };
  }
}

export interface StartUpdatePatientsState {
  error?: string;
  progress?: ImportJobProgress;
}

export async function startUpdatePatientsAction(
  file: File,
  mapping: UpdateColumnMapping,
): Promise<StartUpdatePatientsState> {
  const upstream = new FormData();
  upstream.set("file", file, file.name);
  upstream.set("mapping", JSON.stringify(mapping));

  try {
    const progress = await apiFetchMultipart<ImportJobProgress>(
      "/patients/import-update",
      upstream,
    );
    return { progress };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo importar el fichero." };
  }
}

export async function continueUpdateJobAction(
  jobId: string,
): Promise<StartUpdatePatientsState> {
  try {
    const progress = await apiFetch<ImportJobProgress>(
      `/patients/import-update/${jobId}/continue`,
      { method: "POST" },
    );
    if (progress.status === "completed") {
      revalidatePath("/patients");
    }
    return { progress };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo continuar la importación." };
  }
}

// Called imperatively from PatientPicker (a client component), not bound
// to a <form> — a plain async function a Client Component can invoke on
// every keystroke (debounced) is enough here; no need for useActionState.
// Para el selector de aseguradora del alta rápida dentro de una cita: se pide
// al abrir los campos del paciente nuevo, igual que searchPatientsAction.
export async function listInsuranceOptionsAction(): Promise<InsuranceOption[]> {
  return getInsuranceOptions();
}

export async function searchPatientsAction(
  query: string,
  pageSize = 10,
): Promise<Patient[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  return withInsuranceNames(
    apiFetch<{ data: Patient[] }>(
      `/patients?search=${encodeURIComponent(trimmed)}&pageSize=${Math.min(100, Math.max(1, Math.floor(pageSize)))}`,
    ).then((result) => result.data),
  );
}
