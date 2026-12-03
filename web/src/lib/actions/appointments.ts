"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { toDateKey } from "@/lib/calendar-grid";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { clinicDateInputValue, clinicLocalToUtcIso } from "@/lib/clinic-time";
import { computeDayFreeSlots, findNextFreeSlots } from "@/lib/occupancy";
import { mapFormError } from "@/lib/form-errors";
import type {
  Appointment,
  AppointmentDefaults,
  AppointmentStatus,
  Schedule,
} from "@/lib/types";

export interface AppointmentFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  success?: boolean;
}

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
      patientPhone: ["phone", "teléfono", "telefono"],
      patientEmail: ["email", "correo electrónico", "correo electronico"],
    },
    { patientDocumentId: /documento/i },
    {
      date: "Fecha",
      time: "Hora",
      durationMinutes: "Duración",
      practitionerId: "Profesional",
      status: "Estado",
      notes: "Notas",
      patientFirstName: "Nombre",
      patientLastName: "Apellidos",
      patientDocumentId: "Documento",
      patientDateOfBirth: "Fecha de nacimiento",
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
    ["patientDateOfBirth", "Indica la fecha de nacimiento del paciente."],
    ["patientPhone", "Indica el teléfono del paciente."],
  ];
  return Object.fromEntries(
    required.filter(([field]) => !String(formData.get(field) ?? "").trim()),
  );
}

export interface CalendarAppointment {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  patientId: string;
  patientName: string;
  practitionerId: string | null;
}

// Backs the Escritorio's mini-calendar: one call per visible month, called
// imperatively from a Client Component on navigation (same pattern as
// searchPatientsAction for PatientPicker) rather than a page reload. Reuses
// the existing GET /appointments date-range filter — already scoped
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
): Promise<CalendarAppointment[]> {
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
    patientName: a.patientName ?? "—",
    practitionerId: a.practitionerId,
  }));
}

// Backs the "Próximos horarios libres" suggestions in AppointmentForm, for
// every create flow (Escritorio's "Crear", Agenda's "Nueva cita", the
// patient detail page's dialog, and the full /appointments/new page).
// fromDateKey lets a day already selected on a calendar (Escritorio) anchor
// the search there instead of "right now" — see findNextFreeSlots for how
// that anchor is actually used (today's own time-of-day only matters on the
// very first scanned day). Fetches a rolling two-week window starting at
// the anchor, same date-range endpoint and role-scoping as
// getMonthAppointmentsAction. practitionerId scopes "free" to that
// profesional specifically — for admin/recepcion, AppointmentForm only
// calls this once one is picked (see showSuggestions there); a profesional
// caller is already scoped to themselves server-side regardless.
// durationMinutes is the length of the cita actually being booked —
// AppointmentForm re-calls this whenever its own Duración field changes,
// so the suggested gaps are sized to match instead of always hunting for
// 30-minute ones regardless of what's about to be created.
export async function getNextFreeSlotsAction(
  fromDateKey?: string,
  count = 5,
  practitionerId?: string,
  durationMinutes = 30,
): Promise<string[]> {
  const now = new Date();
  const anchorFromKey = fromDateKey
    ? new Date(clinicLocalToUtcIso(fromDateKey, "00:00"))
    : now;
  const from = anchorFromKey > now ? anchorFromKey : now;

  const daysAhead = 14;
  const to = new Date(from);
  to.setDate(to.getDate() + daysAhead);

  const [schedule, appointments] = await Promise.all([
    apiFetch<Schedule>("/settings/schedule"),
    fetchAllAppointments(from.toISOString(), to.toISOString(), practitionerId),
  ]);

  const appointmentsByDay = new Map<string, Appointment[]>();
  for (const appointment of appointments) {
    const key = clinicDateInputValue(appointment.scheduledAt);
    const list = appointmentsByDay.get(key);
    if (list) {
      list.push(appointment);
    } else {
      appointmentsByDay.set(key, [appointment]);
    }
  }

  return findNextFreeSlots(from, appointmentsByDay, schedule, {
    slotMinutes: durationMinutes,
    count,
    daysAhead,
  }).map((d) => d.toISOString());
}

// Backs the "horas libres" list AppointmentForm shows when the dialog opens
// from a day of Agenda's month grid: every start time still free that day
// for one profesional and one duración, not just the next few. Every export
// of a "use server" file is a public endpoint, so the arguments are checked
// here instead of trusting the form that calls this.
export async function getDayFreeSlotsAction(
  dateKey: string,
  practitionerId?: string,
  durationMinutes = 30,
): Promise<string[]> {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
    ? new Date(`${dateKey}T00:00:00`)
    : null;
  if (
    !day ||
    Number.isNaN(day.getTime()) ||
    toDateKey(day) !== dateKey ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 5 ||
    durationMinutes > 480
  ) {
    return [];
  }

  const end = new Date(clinicLocalToUtcIso(dateKey, "23:59"));
  end.setUTCSeconds(59, 999);
  const [schedule, appointments] = await Promise.all([
    apiFetch<Schedule>("/settings/schedule"),
    fetchAllAppointments(
      clinicLocalToUtcIso(dateKey, "00:00"),
      end.toISOString(),
      practitionerId,
    ),
  ]);

  return computeDayFreeSlots(
    day,
    appointments.filter((a) => clinicDateInputValue(a.scheduledAt) === dateKey),
    schedule,
    durationMinutes,
  );
}

// Backs AppointmentForm's Duración field for a brand-new appointment —
// called imperatively from that Client Component (same pattern as
// getNextFreeSlotsAction) rather than threaded as a prop through every
// dialog that renders the form. 30 here is only a last-resort fallback for
// if the fetch itself fails (network hiccup) — the real default always
// comes from the clinic's own Configuración → Citas.
export async function getAppointmentDefaultDurationAction(): Promise<number> {
  try {
    const defaults = await apiFetch<AppointmentDefaults>(
      "/settings/appointment-defaults",
    );
    return defaults.defaultDurationMinutes;
  } catch {
    return 30;
  }
}

function newAppointmentBody(formData: FormData): {
  scheduledAt: string;
  durationMinutes?: number;
  notes?: string;
  practitionerId?: string;
} | null {
  const date = String(formData.get("date") ?? "").trim();
  const time = String(formData.get("time") ?? "").trim();
  const durationMinutes = String(formData.get("durationMinutes") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  // Absent entirely for a profesional (the field isn't rendered — the
  // backend auto-assigns them); present and required for admin/recepcion.
  const practitionerId = String(formData.get("practitionerId") ?? "").trim();

  if (!date || !time) {
    return null;
  }

  return {
    scheduledAt: clinicLocalToUtcIso(date, time),
    ...(durationMinutes ? { durationMinutes: Number(durationMinutes) } : {}),
    ...(notes ? { notes } : {}),
    ...(practitionerId ? { practitionerId } : {}),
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
  return { success: true };
}

// Shared by both "pick or create a patient, then create their appointment"
// entry points below (the full /appointments/new page and Agenda's dialog)
// — same form shape (a "mode" toggle between an existing PatientPicker
// selection and inline new-patient fields), they only differ in what
// happens once the appointment exists (redirect to it vs. close a dialog
// and revalidate in place). If a new patient is being created, that POST
// happens first and its id feeds the appointment POST right after — no
// transaction spans both calls, so a failure on the appointment step after
// the patient was created leaves an orphan (but valid, reusable) patient
// record rather than silently losing the patient's details.
async function createPatientAndAppointment(
  formData: FormData,
): Promise<
  | { patientId: string; appointment: Appointment }
  | { error?: string; fieldErrors?: Record<string, string> }
> {
  const mode = String(formData.get("mode") ?? "existing");
  let patientId: string;

  if (mode === "new") {
    const missing = missingNewPatientFieldErrors(formData);
    if (Object.keys(missing).length) {
      return { fieldErrors: missing };
    }

    const documentId = String(formData.get("patientDocumentId") ?? "").trim();
    const email = String(formData.get("patientEmail") ?? "").trim();
    const patientBody = {
      firstName: String(formData.get("patientFirstName") ?? "").trim(),
      lastName: String(formData.get("patientLastName") ?? "").trim(),
      dateOfBirth: String(formData.get("patientDateOfBirth") ?? ""),
      phone: String(formData.get("patientPhone") ?? "").trim(),
      // Documento is optional — omitted (not sent as "") when blank, same
      // as every other optional field here: an empty string would still
      // fail @MinLength(1) on the backend even though @IsOptional() lets
      // a genuinely missing key through.
      ...(documentId ? { documentId } : {}),
      ...(email ? { email } : {}),
    };

    try {
      const patient = await apiFetch<{ id: string }>("/patients", {
        method: "POST",
        body: patientBody,
      });
      patientId = patient.id;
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
      return { error: 'Selecciona un paciente o cambia a "Paciente nuevo".' };
    }
  }

  const body = newAppointmentBody(formData);
  if (!body) {
    return missingDateTimeError();
  }

  try {
    const appointment = await apiFetch<Appointment>(
      `/patients/${patientId}/appointments`,
      {
        method: "POST",
        body,
      },
    );
    return { patientId, appointment };
  } catch (err) {
    if (err instanceof ApiError) {
      return appointmentFormError(err.message);
    }
    return { error: "No se pudo crear la cita." };
  }
}

// Used by /appointments/new — the full-page version, still reachable
// directly by URL even though both Escritorio's "Crear" and Agenda's
// "Nueva cita" now go through the dialog (createAppointmentFromAgendaAction)
// instead.
export async function createAppointmentForPatientAction(
  _prevState: AppointmentFormState,
  formData: FormData,
): Promise<AppointmentFormState> {
  const result = await createPatientAndAppointment(formData);
  if (!("patientId" in result)) {
    return result;
  }

  revalidatePath(`/patients/${result.patientId}`);
  revalidatePath("/appointments");
  redirect(`/appointments/${result.appointment.id}`);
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
  return { success: true };
}

// Backs the "Editar" modal on the appointment detail page — revalidates
// and reports success instead of redirecting, so the dialog just closes
// and the page underneath refreshes in place.
export async function rescheduleAppointmentAction(
  id: string,
  date: string,
  time: string,
  durationMinutes: number,
  // Al deshacer un arrastre se devuelve el estado original: mover una cita
  // confirmada la deja programada.
  status?: AppointmentStatus,
): Promise<AppointmentFormState> {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 5 ||
    durationMinutes > 480
  ) {
    return { error: "Indica una fecha, hora y duración válidas." };
  }
  try {
    const appointment = await apiFetch<Appointment>(`/appointments/${id}`, {
      method: "PATCH",
      body: {
        scheduledAt: clinicLocalToUtcIso(date, time),
        durationMinutes,
        ...(status ? { status } : {}),
      },
    });
    revalidatePath("/appointments");
    revalidatePath(`/appointments/${id}`);
    revalidatePath(`/patients/${appointment.patientId}`);
    return { success: true };
  } catch (err) {
    return {
      error:
        err instanceof ApiError
          ? err.message
          : "No se pudo actualizar la cita.",
    };
  }
}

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
  return { success: true };
}

// Cancelar y eliminar desde la lista del día de la Agenda (vista Mes): se
// queda en la misma pantalla y, si falla, devuelve el error para mostrarlo
// en el diálogo en lugar de lanzarlo. Las de abajo redirigen y las siguen
// usando la ficha de la cita. El id va en la ruta de la API, así que se
// acepta solo con forma de identificador.
const APPOINTMENT_ID = /^[\w-]+$/;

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
  return { success: true };
}

export async function cancelAppointmentAction(id: string): Promise<void> {
  await apiFetch(`/appointments/${id}`, {
    method: "PATCH",
    body: { status: "cancelled" },
  });
  revalidatePath("/appointments");
  revalidatePath(`/appointments/${id}`);
  redirect(`/appointments/${id}`);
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
