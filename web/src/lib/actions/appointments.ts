"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { toDateKey } from "@/lib/calendar-grid";
import {
  fetchAppointmentDefaults,
  fetchAppointmentTypes,
} from "@/lib/appointment-defaults";
import {
  QUICK_FROM_STATUSES,
  QUICK_STATUSES,
  UNDO_CANCEL_STATUSES,
} from "@/lib/appointment-status";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { nextAppointment } from "@/lib/patient-appointments";
import { clinicLocalToUtcIso } from "@/lib/clinic-time";
import type { OccupancyAppointment } from "@/lib/occupancy";
import { mapFormError } from "@/lib/form-errors";
import { withInsuranceNames } from "@/lib/insurance";
import {
  getPractitionerOptions,
  type PractitionerOption,
} from "@/lib/practitioners";
import type {
  AgendaAppointment,
  AppointmentType,
  Appointment,
  AppointmentDefaults,
  AppointmentStatus,
  Patient,
  Schedule,
} from "@/lib/types";

// Los identificadores van en la ruta de la API: solo con esa forma.
const APPOINTMENT_ID = /^[\w-]+$/;

export interface AppointmentFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  success?: boolean;
  // El paciente nuevo que sí se ha creado aunque la cita haya fallado.
  createdPatient?: CreatedPatient;
}

export type CreatedPatient = Pick<
  Patient,
  "id" | "firstName" | "lastName" | "documentId" | "phone" | "phone2"
> &
  Partial<
    Pick<
      Patient,
      "legacyId" | "dateOfBirth" | "insuranceEntityId" | "insuranceName"
    >
  >;

function appointmentFormError(
  message: string,
): Pick<AppointmentFormState, "error" | "fieldErrors"> {
  if (/scheduledAt|fecha y hora|fecha, hora/i.test(message)) {
    return {
      fieldErrors: {
        date: "Revisa la fecha y la hora de la cita.",
        time: "Revisa la fecha y la hora de la cita.",
      },
    };
  }
  const mapped = mapFormError(
    message,
    {
      date: [],
      time: [],
      durationMinutes: ["duración", "duracion"],
      practitionerId: ["profesional"],
      appointmentTypeId: ["tipo de cita", "appointmentTypeId"],
      status: ["estado"],
      notes: ["notas"],
      patientFirstName: ["firstName", "nombre"],
      patientLastName: ["lastName", "apellidos"],
      patientDocumentId: [
        "documentId",
        "documento",
        "número de documento",
        "numero de documento",
      ],
      patientDateOfBirth: ["dateOfBirth", "fecha de nacimiento"],
      patientInsuranceEntityId: ["insuranceEntityId", "aseguradora"],
      patientPhone: ["phone", "teléfono", "telefono"],
      patientEmail: ["email", "correo electrónico", "correo electronico"],
    },
    {
      patientDocumentId: /documento/i,
      // Por qué no se puede dar a esa hora: junto a la fecha o la hora, no al
      // final del formulario.
      date: /festivo/i,
      time: /hora elegida|a esa hora/i,
    },
    {
      date: "Fecha",
      time: "Hora",
      durationMinutes: "Duración",
      practitionerId: "Profesional",
      appointmentTypeId: "Tipo de cita",
      status: "Estado",
      notes: "Notas",
      patientFirstName: "Nombre",
      patientLastName: "Apellidos",
      patientDocumentId: "Documento",
      patientDateOfBirth: "Fecha de nacimiento",
      patientInsuranceEntityId: "Aseguradora",
      patientPhone: "Teléfono",
      patientEmail: "Email",
    },
  );
  return {
    ...(Object.keys(mapped.fieldErrors).length
      ? { fieldErrors: mapped.fieldErrors }
      : {}),
    ...(mapped.formError ? { error: mapped.formError } : {}),
  };
}

function missingDateTimeError(): AppointmentFormState {
  return {
    fieldErrors: {
      date: "Indica la fecha de la cita.",
      time: "Indica la hora de la cita.",
    },
  };
}

function missingNewPatientFieldErrors(
  formData: FormData,
): Record<string, string> {
  const required: [string, string][] = [
    ["patientFirstName", "Indica el nombre del paciente."],
    ["patientLastName", "Indica los apellidos del paciente."],
    ["patientPhone", "Indica el teléfono del paciente."],
  ];
  return Object.fromEntries(
    required.filter(([field]) => !String(formData.get(field) ?? "").trim()),
  );
}

// Las citas de un mes, para ofrecer sus horas libres (getBookingMonthAction).
// Reuses the existing GET /appointments date-range filter — already scoped
// correctly per role server-side (profesional forced to their own,
// admin/recepcion see the whole clinic unless practitionerId narrows it).
// practitionerId is what turns the calendar's occupancy colors from "is
// anyone at all busy" into "is this specific profesional busy" — irrelevant
// (and unused) for a profesional caller, who's already scoped server-side
// regardless of what's passed here.
export async function getMonthAppointmentsAction(
  year: number,
  month: number,
  practitionerId?: string,
): Promise<AgendaAppointment[]> {
  const from = clinicLocalToUtcIso(
    toDateKey(new Date(year, month, 1)),
    "00:00",
  );
  const lastDay = toDateKey(new Date(year, month + 1, 0));
  const end = new Date(clinicLocalToUtcIso(lastDay, "23:59"));
  end.setUTCSeconds(59, 999);
  const to = end.toISOString();

  const appointments = await fetchAllAppointments(from, to, practitionerId);

  return appointments.map((a) => ({
    id: a.id,
    scheduledAt: a.scheduledAt,
    durationMinutes: a.durationMinutes,
    status: a.status,
    patientId: a.patientId,
    patientName: a.patientName,
    practitionerId: a.practitionerId,
    practitionerName: a.practitionerName,
    practitionerHonorific: a.practitionerHonorific,
    notes: a.notes,
    outOfHoursUrgent: a.outOfHoursUrgent,
    appointmentTypeId: a.appointmentTypeId,
    appointmentTypeName: a.appointmentTypeName ?? null,
    consultationStatus: a.consultationStatus ?? null,
  }));
}

// Lo que el panel de una cita enseña de su paciente. Pide la ficha, como la
// página de la cita: queda en el registro de accesos, porque enseña datos de
// salud.
export type AppointmentPatient = Pick<
  Patient,
  | "dateOfBirth"
  | "phone"
  | "phone2"
  | "drugAllergies"
  | "drugAllergiesStatus"
  | "drugAllergiesReviewedAt"
>;

export async function getAppointmentPatientAction(
  patientId: string,
): Promise<{ patient?: AppointmentPatient; error?: string }> {
  if (typeof patientId !== "string" || !APPOINTMENT_ID.test(patientId)) {
    return { error: "El paciente no es válido." };
  }
  try {
    const p = await apiFetch<Patient>(`/patients/${patientId}`);
    return {
      patient: {
        dateOfBirth: p.dateOfBirth,
        phone: p.phone,
        phone2: p.phone2,
        drugAllergies: p.drugAllergies,
        drugAllergiesStatus: p.drugAllergiesStatus,
        drugAllergiesReviewedAt: p.drugAllergiesReviewedAt,
      },
    };
  } catch {
    return { error: "No se han podido cargar los datos del paciente." };
  }
}

export interface AppointmentToEdit {
  appointment: AgendaAppointment;
  practitioners: PractitionerOption[] | null;
  durationOptions: number[];
  appointmentTypes: AppointmentType[];
}

// La próxima cita de un paciente, para enseñarla junto a su nombre.
export interface NextAppointment {
  id: string;
  scheduledAt: string;
  practitionerName: string | null;
  practitionerHonorific: Appointment["practitionerHonorific"];
}

// Cuántos pacientes se miran de una vez (los que caben en el buscador).
const NEXT_APPOINTMENTS_MAX = 10;

// La próxima cita pendiente de cada uno de esos pacientes, para el buscador
// de Inicio: sin ella, cambiar la cita de quien llama eran siete pasos. Sale
// de la misma consulta de citas que la ficha, así que quién ve qué lo decide
// el backend (un profesional, solo las suyas; sin acceso a la Agenda, nada).
// Si la de alguno falla, ese paciente se queda sin ella: es un dato de más,
// no puede romper el buscador.
export async function getNextAppointmentsAction(
  patientIds: string[],
): Promise<Record<string, NextAppointment>> {
  if (!Array.isArray(patientIds)) return {};
  const ids = [...new Set(patientIds)]
    .filter((id) => typeof id === "string" && APPOINTMENT_ID.test(id))
    .slice(0, NEXT_APPOINTMENTS_MAX);
  const from = encodeURIComponent(new Date().toISOString());
  const found = await Promise.all(
    ids.map(async (patientId) => {
      try {
        const page = await apiFetch<{ data: Appointment[] }>(
          `/appointments?patientId=${patientId}&from=${from}&pageSize=5`,
        );
        return nextAppointment(page.data);
      } catch {
        return null;
      }
    }),
  );
  const next: Record<string, NextAppointment> = {};
  ids.forEach((patientId, i) => {
    const appointment = found[i];
    if (!appointment) return;
    next[patientId] = {
      id: appointment.id,
      scheduledAt: appointment.scheduledAt,
      practitionerName: appointment.practitionerName ?? null,
      practitionerHonorific: appointment.practitionerHonorific ?? null,
    };
  });
  return next;
}

// Lo que hace falta para cambiar una cita desde una lista que solo lleva lo
// que enseña («Citas por recolocar»).
export async function getAppointmentToEditAction(
  id: string,
): Promise<{ data?: AppointmentToEdit; error?: string }> {
  if (typeof id !== "string" || !APPOINTMENT_ID.test(id)) {
    return { error: "La cita no es válida." };
  }
  try {
    const [appointment, practitioners, { durationOptions }, appointmentTypes] =
      await Promise.all([
        apiFetch<Appointment>(`/appointments/${id}`),
        getPractitionerOptions(),
        fetchAppointmentDefaults(),
        fetchAppointmentTypes(),
      ]);
    return {
      data: { appointment, practitioners, durationOptions, appointmentTypes },
    };
  } catch {
    return { error: "No se ha podido abrir la cita. Inténtalo de nuevo." };
  }
}

export interface BookingMonth extends AppointmentDefaults {
  appointments: (OccupancyAppointment & { id: string })[];
  schedule: Schedule;
  appointmentTypes: AppointmentType[];
}

// Todo lo que el modal de «Nueva cita» necesita para ofrecer las horas de un
// mes. En una sola acción porque Next ejecuta las de un mismo cliente de una
// en una. De las citas solo sale lo que ocupa hueco, no de quién son.
export async function getBookingMonthAction(
  year: number,
  month: number,
): Promise<BookingMonth> {
  const [appointments, schedule, defaults, appointmentTypes] =
    await Promise.all([
      getMonthAppointmentsAction(year, month),
      apiFetch<Schedule>("/settings/schedule"),
      fetchAppointmentDefaults(),
      fetchAppointmentTypes(),
    ]);
  return {
    appointments: appointments.map((a) => ({
      id: a.id,
      scheduledAt: a.scheduledAt,
      durationMinutes: a.durationMinutes,
      status: a.status,
      practitionerId: a.practitionerId,
    })),
    schedule,
    appointmentTypes,
    ...defaults,
  };
}

function newAppointmentBody(formData: FormData): {
  scheduledAt: string;
  durationMinutes?: number;
  notes?: string;
  practitionerId?: string;
  outOfHoursUrgent?: true;
  appointmentTypeId?: string;
} | null {
  const date = String(formData.get("date") ?? "").trim();
  const time = String(formData.get("time") ?? "").trim();
  const durationMinutes = String(formData.get("durationMinutes") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  // Absent entirely for a profesional (the field isn't rendered — the
  // backend auto-assigns them); present and required for admin/recepcion.
  const practitionerId = String(formData.get("practitionerId") ?? "").trim();
  const appointmentTypeId = String(
    formData.get("appointmentTypeId") ?? "",
  ).trim();

  if (!date || !time) {
    return null;
  }

  return {
    scheduledAt: clinicLocalToUtcIso(date, time),
    ...(durationMinutes ? { durationMinutes: Number(durationMinutes) } : {}),
    ...(notes ? { notes } : {}),
    ...(practitionerId ? { practitionerId } : {}),
    // «Urgencia fuera de horario», elegida en «Otra hora».
    ...(formData.get("outOfHoursUrgent") === "true"
      ? { outOfHoursUrgent: true as const }
      : {}),
    ...(appointmentTypeId ? { appointmentTypeId } : {}),
  };
}

// Backs the "Nueva cita" modal on the patient detail page — revalidates
// and reports success instead of redirecting, so the dialog just closes
// and the Agenda card underneath refreshes in place.
export async function createAppointmentAction(
  patientId: string,
  _prevState: AppointmentFormState,
  formData: FormData,
): Promise<AppointmentFormState> {
  const body = newAppointmentBody(formData);
  if (!body) {
    return missingDateTimeError();
  }

  try {
    await apiFetch<Appointment>(`/patients/${patientId}/appointments`, {
      method: "POST",
      body,
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return appointmentFormError(err.message);
    }
    return { error: "No se pudo crear la cita." };
  }

  revalidatePath(`/patients/${patientId}`);
  revalidatePath("/appointments");
  revalidatePath("/dashboard");
  return { success: true };
}

// The patient is either an existing PatientPicker selection or a new one
// ("mode"). If a new patient is being created, that POST happens first and its
// id feeds the appointment POST right after — no transaction spans both calls,
// so when only the appointment fails the patient is returned as
// createdPatient: the form keeps them selected and a retry doesn't register
// them twice.
async function createPatientAndAppointment(
  formData: FormData,
): Promise<{ patientId: string } | AppointmentFormState> {
  const body = newAppointmentBody(formData);
  if (!body) {
    return missingDateTimeError();
  }

  const mode = String(formData.get("mode") ?? "existing");
  let patientId: string;
  let createdPatient: CreatedPatient | undefined;

  if (mode === "new") {
    const missing = missingNewPatientFieldErrors(formData);
    if (Object.keys(missing).length) {
      return { fieldErrors: missing };
    }

    const documentId = String(formData.get("patientDocumentId") ?? "").trim();
    const dateOfBirth = String(formData.get("patientDateOfBirth") ?? "").trim();
    const email = String(formData.get("patientEmail") ?? "").trim();
    const insuranceEntityId = String(
      formData.get("patientInsuranceEntityId") ?? "",
    ).trim();
    const patientBody = {
      firstName: String(formData.get("patientFirstName") ?? "").trim(),
      lastName: String(formData.get("patientLastName") ?? "").trim(),
      phone: String(formData.get("patientPhone") ?? "").trim(),
      // Optional fields are omitted (not sent as "") when blank: an empty
      // string would still fail @MinLength(1)/@IsDateString/@IsUUID on the
      // backend even though @IsOptional() lets a genuinely missing key
      // through. La fecha de nacimiento no se pide al dar la cita; la
      // aseguradora sí, porque decide cómo se factura la visita.
      ...(documentId ? { documentId } : {}),
      ...(dateOfBirth ? { dateOfBirth } : {}),
      ...(email ? { email } : {}),
      ...(insuranceEntityId ? { insuranceEntityId } : {}),
    };

    try {
      const patient = await apiFetch<Patient>("/patients", {
        method: "POST",
        body: patientBody,
      });
      patientId = patient.id;
      createdPatient = {
        id: patient.id,
        firstName: patient.firstName,
        lastName: patient.lastName,
        documentId: patient.documentId,
        phone: patient.phone,
        phone2: patient.phone2,
        legacyId: patient.legacyId,
        dateOfBirth: patient.dateOfBirth,
        insuranceEntityId: patient.insuranceEntityId,
      };
    } catch (err) {
      if (err instanceof ApiError) {
        const mapped = appointmentFormError(err.message);
        return Object.keys(mapped.fieldErrors ?? {}).length
          ? mapped
          : {
              error: `No se pudo crear el paciente: ${mapped.error ?? err.message}`,
            };
      }
      return { error: "No se pudo crear el paciente." };
    }
  } else {
    patientId = String(formData.get("patientId") ?? "").trim();
    if (!patientId) {
      // Junto al buscador (PatientPicker), que también lo comprueba antes
      // de enviar; el mismo texto que AppointmentForm.
      return {
        fieldErrors: {
          patientSearch: "Elige un paciente de la lista o crea uno nuevo.",
        },
      };
    }
  }

  try {
    await apiFetch<Appointment>(`/patients/${patientId}/appointments`, {
      method: "POST",
      body,
    });
    return { patientId };
  } catch (err) {
    // Queda elegido en el buscador, que enseña también su aseguradora.
    if (createdPatient) {
      [createdPatient] = await withInsuranceNames([
        {
          ...createdPatient,
          insuranceEntityId: createdPatient.insuranceEntityId ?? null,
        },
      ]);
    }
    return {
      ...(err instanceof ApiError
        ? appointmentFormError(err.message)
        : { error: "No se pudo crear la cita." }),
      createdPatient,
    };
  }
}

// Backs the "Nueva cita" dialog on Agenda — revalidates and reports success
// instead of redirecting, so the dialog just closes and the list
// underneath refreshes in place rather than navigating to a whole new
// screen.
export async function createAppointmentFromAgendaAction(
  _prevState: AppointmentFormState,
  formData: FormData,
): Promise<AppointmentFormState> {
  const result = await createPatientAndAppointment(formData);
  if (!("patientId" in result)) {
    return result;
  }

  revalidatePath(`/patients/${result.patientId}`);
  revalidatePath("/appointments");
  revalidatePath("/dashboard");
  return { success: true };
}

// Backs the "Editar" modal on the appointment detail page — revalidates
// and reports success instead of redirecting, so the dialog just closes
// and the page underneath refreshes in place.
export async function updateAppointmentAction(
  id: string,
  _prevState: AppointmentFormState,
  formData: FormData,
): Promise<AppointmentFormState> {
  const date = String(formData.get("date") ?? "").trim();
  const time = String(formData.get("time") ?? "").trim();
  const durationMinutes = String(formData.get("durationMinutes") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  // Absent for profesional (field not rendered) — a profesional can't
  // reassign their own appointment to someone else, only admin/recepcion do.
  const practitionerId = String(formData.get("practitionerId") ?? "").trim();

  if (!date || !time) {
    return missingDateTimeError();
  }

  const body = {
    scheduledAt: clinicLocalToUtcIso(date, time),
    ...(durationMinutes ? { durationMinutes: Number(durationMinutes) } : {}),
    notes: notes || null,
    ...(status ? { status } : {}),
    ...(practitionerId ? { practitionerId } : {}),
    // «Urgencia fuera de horario», elegida en «Otra hora» al buscar hueco.
    ...(formData.get("outOfHoursUrgent") === "true"
      ? { outOfHoursUrgent: true }
      : {}),
    // Solo si el formulario lo trae: vacío es quitarle el tipo.
    ...(formData.has("appointmentTypeId")
      ? {
          appointmentTypeId:
            String(formData.get("appointmentTypeId")).trim() || null,
        }
      : {}),
  };

  let appointment: Appointment;
  try {
    appointment = await apiFetch<Appointment>(`/appointments/${id}`, {
      method: "PATCH",
      body,
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return appointmentFormError(err.message);
    }
    return { error: "No se pudo actualizar la cita." };
  }

  revalidatePath("/appointments");
  revalidatePath(`/appointments/${id}`);
  revalidatePath(`/patients/${appointment.patientId}`);
  revalidatePath("/dashboard");
  return { success: true };
}

// Cancelar y eliminar sin salir de la pantalla: si falla, devuelve el error
// para mostrarlo en el diálogo en lugar de lanzarlo. Eliminar desde la ficha
// de la cita usa la de abajo, que redirige (la cita deja de existir).
export async function cancelAppointmentInPlaceAction(
  id: string,
): Promise<AppointmentFormState> {
  if (typeof id !== "string" || !APPOINTMENT_ID.test(id)) {
    return { error: "La cita no es válida." };
  }
  try {
    await apiFetch(`/appointments/${id}`, {
      method: "PATCH",
      body: { status: "cancelled" },
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError ? err.message : "No se pudo cancelar la cita.",
    };
  }
  revalidatePath("/appointments");
  revalidatePath(`/appointments/${id}`);
  revalidatePath("/dashboard");
  return { success: true };
}

// Cambio de estado de un clic desde Inicio y la Agenda («Ha llegado», «En
// consulta», «Completada», «No presentado»). Quién puede cambiar qué cita lo
// decide el backend (un profesional, solo las suyas).
export async function setAppointmentStatusAction(
  id: string,
  status: AppointmentStatus,
): Promise<AppointmentFormState> {
  if (!QUICK_STATUSES.includes(status)) {
    return { error: "El estado no es válido." };
  }
  return patchAppointmentStatus(id, status);
}

// «Deshacer» en el aviso de un cambio de un clic: vuelve al estado de antes,
// que solo puede ser uno desde el que se ofrece ese cambio. El mismo permiso
// que el cambio (lo decide el backend).
export async function undoAppointmentStatusAction(
  id: string,
  status: AppointmentStatus,
): Promise<AppointmentFormState> {
  if (!QUICK_FROM_STATUSES.includes(status)) {
    return { error: "El estado no es válido." };
  }
  return patchAppointmentStatus(id, status);
}

// «Deshacer» en el aviso de una cancelación: la cita vuelve al estado que
// tenía. Si entretanto su hueco se dio a otra, el backend lo rechaza y se
// dice (ver «reactivated» en AppointmentsService.update).
export async function undoCancelAppointmentAction(
  id: string,
  status: AppointmentStatus,
): Promise<AppointmentFormState> {
  if (!UNDO_CANCEL_STATUSES.includes(status)) {
    return { error: "El estado no es válido." };
  }
  return patchAppointmentStatus(id, status);
}

async function patchAppointmentStatus(
  id: string,
  status: AppointmentStatus,
): Promise<AppointmentFormState> {
  if (typeof id !== "string" || !APPOINTMENT_ID.test(id)) {
    return { error: "La cita no es válida." };
  }
  try {
    await apiFetch(`/appointments/${id}`, {
      method: "PATCH",
      body: { status },
    });
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudo cambiar el estado de la cita.",
    };
  }
  revalidatePath("/appointments");
  revalidatePath(`/appointments/${id}`);
  revalidatePath("/dashboard");
  return { success: true };
}

// Mismo permiso que deleteAppointmentAction: solo admin/recepcion, y lo
// comprueba el backend.
export async function deleteAppointmentInPlaceAction(
  id: string,
): Promise<AppointmentFormState> {
  if (typeof id !== "string" || !APPOINTMENT_ID.test(id)) {
    return { error: "La cita no es válida." };
  }
  try {
    await apiFetch(`/appointments/${id}`, { method: "DELETE" });
  } catch (err) {
    return {
      error:
        err instanceof ApiError ? err.message : "No se pudo eliminar la cita.",
    };
  }
  revalidatePath("/appointments");
  revalidatePath("/dashboard");
  return { success: true };
}

// admin/recepcion only (el backend ya devuelve 403 a cualquier otro rol —
// ver AppointmentsController.remove). Distinto de cancelar: esto quita la
// cita de la agenda de verdad (duplicada, hueco de prueba), no la deja
// visible como "Cancelada" en el histórico.
export async function deleteAppointmentAction(id: string): Promise<void> {
  await apiFetch(`/appointments/${id}`, { method: "DELETE" });
  revalidatePath("/appointments");
  redirect("/appointments");
}
