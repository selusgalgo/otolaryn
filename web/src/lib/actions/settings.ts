"use server";

import { revalidatePath } from "next/cache";
import { apiFetch, apiFetchMultipart, ApiError } from "@/lib/api";
import { appointmentDefaultsFromFormData } from "@/lib/appointment-durations";
import { scheduleFromFormData } from "@/lib/schedule";
import type {
  AntecedenteCategory,
  AntecedenteType,
  AppointmentDefaults,
  ClinicProfile,
  DeviceLock,
  HolidaySettings,
  InsuranceEntity,
  PractitionerSchedules,
  Schedule,
  WhatsappConnection,
} from "@/lib/types";

export interface ScheduleFormState {
  error?: string;
  success?: boolean;
}

export async function beginWhatsappConnection(): Promise<{
  appId?: string;
  configId?: string;
  state?: string;
  error?: string;
}> {
  try {
    return await apiFetch("/settings/whatsapp-connection/begin", {
      method: "POST",
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se ha podido iniciar la conexión.",
    };
  }
}

export async function completeWhatsappConnection(input: {
  state: string;
  code: string;
  wabaId: string;
  phoneNumberId: string;
}): Promise<{ status?: string; error?: string }> {
  try {
    return await apiFetch("/settings/whatsapp-connection/complete", {
      method: "POST",
      body: input,
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError && err.status < 500
          ? err.message
          : "Se ha interrumpido la respuesta. Comprueba el estado de la conexión antes de volver a intentarlo.",
    };
  }
}

// Marca (o desmarca) a mano la revisión de antecedentes o de aseguradoras.
export async function setSetupReviewAction(
  kind: "antecedentes" | "insurers",
  reviewed: boolean,
): Promise<{ error?: string }> {
  try {
    await apiFetch("/settings/setup-status/reviews", {
      method: "PATCH",
      body: { [kind]: reviewed },
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se ha podido guardar la revisión.",
    };
  }
  revalidatePath("/settings", "layout");
  revalidatePath("/dashboard");
  return {};
}

// Solo comprueba la conexión ya activa: no activa nada.
export async function checkWhatsappConnection(): Promise<{
  connection?: WhatsappConnection;
  error?: string;
}> {
  try {
    const connection = await apiFetch<WhatsappConnection>(
      "/settings/whatsapp-connection/check",
      { method: "POST" },
    );
    revalidatePath("/settings", "layout");
    return { connection };
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se ha podido comprobar la conexión.",
    };
  }
}

// Activa una cuenta ya vinculada (Meta empieza a enviar sus mensajes) y la
// comprueba para conocer su número.
export async function activateWhatsappConnection(): Promise<{
  connection?: WhatsappConnection;
  error?: string;
}> {
  try {
    await apiFetch("/settings/whatsapp-connection/activate", {
      method: "POST",
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se ha podido activar la conexión.",
    };
  }
  const checked = await checkWhatsappConnection();
  revalidatePath("/settings", "layout");
  return checked.connection ? checked : { connection: { status: "ready" } };
}

export async function updateWhatsappBookingAction(
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  try {
    await apiFetch("/settings/whatsapp-booking", {
      method: "PATCH",
      body: {
        clinicEnabled: formData.get("clinicEnabled") === "on",
        askReason: formData.get("askReason") === "on",
        horizonDays: Number(formData.get("horizonDays")),
        leadMinutes: Number(formData.get("leadMinutes")),
        cancellationEnabled: formData.get("cancellationEnabled") === "on",
        cancellationNoticeHours: Number(
          formData.get("cancellationNoticeHours"),
        ),
        features: {
          welcome: String(formData.get("welcome") ?? "").trim(),
          // Otro teléfono u otro horario solo si se marca expresamente.
          receptionPhone: formData.has("ownReceptionPhone")
            ? String(formData.get("receptionPhone") ?? "").trim()
            : "",
          receptionHours: String(formData.get("receptionHours") ?? "").trim(),
          customReceptionHours: formData.has("customReceptionHours"),
          reschedule: formData.has("reschedule"),
          notifyReception: formData.has("notifyReception"),
          reminderHours: Number(formData.get("reminderHours")),
          reminderTemplateName: String(
            formData.get("reminderTemplateName") ?? "",
          ).trim(),
          reminderTemplateLanguage: String(
            formData.get("reminderTemplateLanguage") ?? "es_ES",
          ).trim(),
          restrictHours: formData.has("restrictHours"),
          hours: formData
            .getAll("rangeId")
            .map(String)
            .map((id) => ({
              weekday: Number(formData.get(`weekday-${id}`)),
              start: String(formData.get(`start-${id}`) ?? ""),
              end: String(formData.get(`end-${id}`) ?? ""),
            })),
        },
        practitionerIds: formData.getAll("practitionerIds").map(String),
      },
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudo guardar la configuración.",
    };
  }
  revalidatePath("/settings", "layout");
  return { success: true };
}

// admin, own clinic.
export async function updateScheduleAction(
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  try {
    await apiFetch<Schedule>("/settings/schedule", {
      method: "PATCH",
      body: { days: scheduleFromFormData(formData) },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo guardar el horario." };
  }

  revalidatePath("/settings", "layout");
  return { success: true };
}

// Todo lo que sigue, hasta las duraciones, es de administración y de su propia
// clínica: lo comprueba la API.
async function saveSchedules(
  path: string,
  init: { method: "POST" | "PUT" | "DELETE"; body?: unknown },
  fallback: string,
): Promise<ScheduleFormState> {
  try {
    await apiFetch<PractitionerSchedules>(path, init);
  } catch (err) {
    return { error: err instanceof ApiError ? err.message : fallback };
  }
  revalidatePath("/settings", "layout");
  // El horario de cada uno también se edita desde su usuario.
  revalidatePath("/users", "layout");
  return { success: true };
}

export async function updatePractitionerScheduleAction(
  practitionerId: string,
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  return saveSchedules(
    `/settings/practitioner-schedules/${encodeURIComponent(practitionerId)}`,
    { method: "PUT", body: { days: scheduleFromFormData(formData) } },
    "No se pudo guardar el horario.",
  );
}

export async function resetPractitionerScheduleAction(
  practitionerId: string,
): Promise<ScheduleFormState> {
  return saveSchedules(
    `/settings/practitioner-schedules/${encodeURIComponent(practitionerId)}`,
    { method: "DELETE" },
    "No se pudo quitar el horario propio.",
  );
}

function periodBody(formData: FormData) {
  return {
    startsOn: String(formData.get("startsOn") ?? ""),
    endsOn: String(formData.get("endsOn") ?? ""),
    days: scheduleFromFormData(formData),
  };
}

export async function createSchedulePeriodAction(
  practitionerId: string,
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  if (!formData.get("startsOn") || !formData.get("endsOn")) {
    return { error: "Indica el primer y el último día del turno." };
  }
  return saveSchedules(
    `/settings/practitioner-schedules/${encodeURIComponent(practitionerId)}/periods`,
    { method: "POST", body: periodBody(formData) },
    "No se pudo guardar el turno.",
  );
}

export async function updateSchedulePeriodAction(
  id: string,
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  if (!formData.get("startsOn") || !formData.get("endsOn")) {
    return { error: "Indica el primer y el último día del turno." };
  }
  return saveSchedules(
    `/settings/schedule-periods/${encodeURIComponent(id)}`,
    { method: "PUT", body: periodBody(formData) },
    "No se pudo guardar el turno.",
  );
}

export async function deleteSchedulePeriodAction(
  id: string,
): Promise<ScheduleFormState> {
  return saveSchedules(
    `/settings/schedule-periods/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "No se pudo quitar el turno.",
  );
}

export async function createAbsenceAction(
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const value = (name: string) =>
    String(formData.get(name) ?? "").trim() || undefined;
  const startsOn = value("startsOn");
  if (!startsOn) return { error: "Indica el primer día." };
  return saveSchedules(
    "/settings/absences",
    {
      method: "POST",
      body: {
        practitionerId: value("practitionerId"),
        startsOn,
        // Sin último día es de un solo día.
        endsOn: value("endsOn") ?? startsOn,
        startTime: value("startTime"),
        endTime: value("endTime"),
        reason: value("reason"),
      },
    },
    "No se pudo guardar la ausencia.",
  );
}

export async function deleteAbsenceAction(
  id: string,
): Promise<ScheduleFormState> {
  return saveSchedules(
    `/settings/absences/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "No se pudo eliminar la ausencia.",
  );
}

// Festivos (admin, su clínica). Cada acción devuelve el error de la API para
// enseñarlo donde se pidió.
async function saveHolidays(
  path: string,
  init: { method: "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown },
  fallback: string,
): Promise<ScheduleFormState> {
  try {
    await apiFetch<HolidaySettings>(path, init);
  } catch (err) {
    return { error: err instanceof ApiError ? err.message : fallback };
  }
  revalidatePath("/settings", "layout");
  return { success: true };
}

// Guarda la comunidad y vuelve a cargar los festivos oficiales desde hoy.
export async function setHolidayRegionAction(
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const region = String(formData.get("region") ?? "").trim();
  return saveHolidays(
    "/settings/holidays/region",
    { method: "PUT", body: { region: region || null } },
    "No se pudieron cargar los festivos.",
  );
}

export async function saveHolidayAction(
  id: string | null,
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const date = String(formData.get("date") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!date) return { error: "Indica el día del festivo." };
  if (!name) return { error: "Indica el nombre del festivo." };
  return id
    ? saveHolidays(
        `/settings/holidays/${encodeURIComponent(id)}`,
        { method: "PATCH", body: { date, name } },
        "No se pudo guardar el festivo.",
      )
    : saveHolidays(
        "/settings/holidays",
        { method: "POST", body: { date, name } },
        "No se pudo guardar el festivo.",
      );
}

export async function deleteHolidayAction(
  id: string,
): Promise<ScheduleFormState> {
  return saveHolidays(
    `/settings/holidays/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "No se pudo eliminar el festivo.",
  );
}

export interface AppointmentDefaultsFormState {
  error?: string;
  success?: boolean;
}

// admin, own clinic.
export async function updateAppointmentDefaultsAction(
  _prevState: AppointmentDefaultsFormState,
  formData: FormData,
): Promise<AppointmentDefaultsFormState> {
  try {
    await apiFetch<AppointmentDefaults>("/settings/appointment-defaults", {
      method: "PATCH",
      body: appointmentDefaultsFromFormData(formData),
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudieron guardar las duraciones." };
  }

  revalidatePath("/settings", "layout");
  return { success: true };
}

export interface ClinicProfileFormState {
  error?: string;
  success?: boolean;
}

// admin, own clinic. FormData (not a JSON body) because the logo field is a
// real <input type="file"> — a Server Action can receive that File straight
// from the form, and it survives being re-packed into the FormData
// apiFetchMultipart forwards to the API untouched.
export async function updateClinicProfileAction(
  _prevState: ClinicProfileFormState,
  formData: FormData,
): Promise<ClinicProfileFormState> {
  try {
    await apiFetchMultipart<ClinicProfile>(
      "/settings/clinic-profile",
      formData,
      "PATCH",
    );
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo guardar el perfil de la clínica." };
  }

  revalidatePath("/settings", "layout");
  return { success: true };
}

export interface DeviceLockActionState {
  error?: string;
  deviceLock?: DeviceLock;
}

// admin, own clinic. Imperative (not bound to a <form>) — the toggle is its
// own small mutation, like AntecedenteTypesForm's checkbox.
export async function updateDeviceLockAction(
  enabled: boolean,
): Promise<DeviceLockActionState> {
  try {
    const deviceLock = await apiFetch<DeviceLock>("/settings/device-lock", {
      method: "PATCH",
      body: { enabled },
    });
    revalidatePath("/settings", "layout");
    return { deviceLock };
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo actualizar el bloqueo por dispositivo." };
  }
}

export interface GenerateDeviceCredentialState {
  error?: string;
  // token is only ever present in the single response right after
  // generating it — nothing re-reads it later, since only its hash is
  // stored server-side.
  token?: string;
  deviceLock?: DeviceLock;
}

export async function generateDeviceCredentialAction(): Promise<GenerateDeviceCredentialState> {
  try {
    const { token, ...deviceLock } = await apiFetch<
      DeviceLock & { token: string }
    >("/settings/device-lock/credential", { method: "POST" });
    revalidatePath("/settings", "layout");
    return { token, deviceLock };
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo generar la credencial." };
  }
}

export async function revokeDeviceCredentialAction(): Promise<DeviceLockActionState> {
  try {
    const deviceLock = await apiFetch<DeviceLock>(
      "/settings/device-lock/credential",
      {
        method: "DELETE",
      },
    );
    revalidatePath("/settings", "layout");
    return { deviceLock };
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo revocar la credencial." };
  }
}

export interface CatalogActionState {
  error?: string;
}

// Called from CatalogList's dialogs (antecedentes and aseguradoras): each
// save, (de)activation or deletion is confirmed there first.
export async function createAntecedenteTypeAction(
  name: string,
  category: AntecedenteCategory,
): Promise<{ error?: string; type?: AntecedenteType }> {
  try {
    const type = await apiFetch<AntecedenteType>("/antecedente-types", {
      method: "POST",
      body: { name, category },
    });
    revalidatePath("/settings", "layout");
    return { type };
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo crear el antecedente." };
  }
}

export async function updateAntecedenteTypeAction(
  id: string,
  patch: { name?: string; active?: boolean; displayOrder?: number },
): Promise<CatalogActionState> {
  try {
    await apiFetch<AntecedenteType>(`/antecedente-types/${id}`, {
      method: "PATCH",
      body: patch,
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo actualizar el antecedente." };
  }
  revalidatePath("/settings", "layout");
  return {};
}

// A 409 here means the type is already marked on some patient — surfaced
// as-is (the backend's own message already says to desactivar instead),
// not swallowed into a generic error.
export async function deleteAntecedenteTypeAction(
  id: string,
): Promise<CatalogActionState> {
  try {
    await apiFetch(`/antecedente-types/${id}`, { method: "DELETE" });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo eliminar el antecedente." };
  }
  revalidatePath("/settings", "layout");
  return {};
}

export async function createInsuranceEntityAction(
  name: string,
): Promise<{ error?: string; entity?: InsuranceEntity }> {
  try {
    const entity = await apiFetch<InsuranceEntity>("/insurance-entities", {
      method: "POST",
      body: { name },
    });
    revalidatePath("/settings", "layout");
    return { entity };
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo crear la aseguradora." };
  }
}

export async function updateInsuranceEntityAction(
  id: string,
  patch: { name?: string; active?: boolean },
): Promise<CatalogActionState> {
  try {
    await apiFetch<InsuranceEntity>(`/insurance-entities/${id}`, {
      method: "PATCH",
      body: patch,
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo guardar la aseguradora." };
  }
  revalidatePath("/settings", "layout");
  return {};
}

// Unifica `id` en `targetId`: sus pacientes y consultas pasan a `targetId`
// y `id` desaparece. Para las duplicadas por erratas de una importación.
export async function mergeInsuranceEntityAction(
  id: string,
  targetId: string,
): Promise<{ error?: string; patients?: number; clinicalEntries?: number }> {
  try {
    const moved = await apiFetch<{ patients: number; clinicalEntries: number }>(
      `/insurance-entities/${id}/merge`,
      { method: "POST", body: { targetId } },
    );
    revalidatePath("/settings", "layout");
    return moved;
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo unificar la aseguradora." };
  }
}

export async function deleteInsuranceEntityAction(
  id: string,
): Promise<CatalogActionState> {
  try {
    await apiFetch(`/insurance-entities/${id}`, { method: "DELETE" });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "No se pudo eliminar la aseguradora." };
  }
  revalidatePath("/settings", "layout");
  return {};
}

// Catálogo de tipos de cita (Configuración → Citas).
export async function saveAppointmentTypeAction(
  id: string | null,
  _prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const durationMinutes = Number(formData.get("durationMinutes"));
  if (!name) return { error: "Indica el nombre del tipo de cita." };
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5) {
    return { error: "Indica la duración en minutos (5 como mínimo)." };
  }
  const body = {
    name,
    durationMinutes,
    practitionerIds: formData.getAll("practitionerIds").map(String),
    whatsapp: formData.has("whatsapp"),
  };
  try {
    await apiFetch(
      id
        ? `/settings/appointment-types/${encodeURIComponent(id)}`
        : "/settings/appointment-types",
      { method: id ? "PATCH" : "POST", body },
    );
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudo guardar el tipo de cita.",
    };
  }
  revalidatePath("/settings", "layout");
  revalidatePath("/appointments");
  return { success: true };
}

export async function archiveAppointmentTypeAction(
  id: string,
): Promise<ScheduleFormState> {
  try {
    await apiFetch(`/settings/appointment-types/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudo quitar el tipo de cita.",
    };
  }
  revalidatePath("/settings", "layout");
  revalidatePath("/appointments");
  return { success: true };
}
