"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { agendaHref, shiftDays } from "@/lib/agenda-period";
import { apiFetch, ApiError } from "@/lib/api";
import { fetchAppointmentDefaults } from "@/lib/appointment-defaults";
import { fetchAllAppointments } from "@/lib/appointments-range";
import { getCurrentUser } from "@/lib/auth";
import { firstDayWithSlots, groupByClinicDay } from "@/lib/booking";
import { clinicDateInputValue, clinicLocalToUtcIso } from "@/lib/clinic-time";
import { decodeJwtClaims } from "@/lib/jwt";
import { getPractitionerOptions } from "@/lib/practitioners";
import { HONORIFICS, practicesMedicine } from "@/lib/roles";
import { getSessionToken } from "@/lib/session";
import type { ConfirmableStep, TeamChoice } from "@/lib/setup-assistant";
import type {
  AppointmentType,
  HolidaySettings,
  Honorific,
  Schedule,
} from "@/lib/types";
import {
  setHolidayRegionAction,
  updateClinicProfileAction,
  updateScheduleAction,
  type ScheduleFormState,
} from "./settings";

// Los pasos del asistente de configuración: guardan con las mismas acciones que
// Configuración y apuntan el paso como revisado. Que sea administrador de esa
// clínica lo comprueba la API en cada llamada.

export interface SetupStepState {
  error?: string;
  success?: boolean;
}

function failure(err: unknown, fallback: string): SetupStepState {
  return { error: err instanceof ApiError ? err.message : fallback };
}

export async function confirmSetupStepAction(
  step: ConfirmableStep,
): Promise<SetupStepState> {
  try {
    await apiFetch("/settings/setup-status/assistant", {
      method: "PATCH",
      body: { confirmedStep: step },
    });
  } catch (err) {
    return failure(err, "No se pudo guardar el paso.");
  }
  revalidatePath("/settings", "layout");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function saveClinicStepAction(
  prevState: SetupStepState,
  formData: FormData,
): Promise<SetupStepState> {
  const saved = await updateClinicProfileAction(prevState, formData);
  return saved.error ? saved : confirmSetupStepAction("clinic");
}

// El horario y la comunidad van en el mismo formulario. Los festivos oficiales
// solo se vuelven a cargar si cambia la comunidad: recargarlos deshace los que
// se hubieran cambiado a mano.
export async function saveHoursStepAction(
  prevState: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const saved = await updateScheduleAction(prevState, formData);
  if (saved.error) return saved;
  const region = String(formData.get("region") ?? "").trim();
  try {
    const holidays = await apiFetch<HolidaySettings>("/settings/holidays");
    if (region !== (holidays.region ?? "")) {
      const loaded = await setHolidayRegionAction({}, formData);
      if (loaded.error) return loaded;
    }
  } catch (err) {
    return failure(
      err,
      "El horario está guardado, pero no se pudieron cargar los festivos.",
    );
  }
  // El paso ya queda apuntado: la API lo hace al guardar el horario.
  return { success: true };
}

export async function saveTeamStepAction(
  choice: TeamChoice,
  honorific: Honorific | null,
): Promise<SetupStepState> {
  const userId = decodeJwtClaims(await getSessionToken())?.sub;
  if (!userId) return { error: "Tu sesión ha caducado. Vuelve a entrar." };
  const me = await getCurrentUser();
  const practices = practicesMedicine(me.role, me.staffFunction);
  const willPractice = choice !== "others";
  if (willPractice && !practices) {
    if (!honorific || !HONORIFICS.includes(honorific)) {
      return { error: "Elige tu tratamiento: Dr. o Dra." };
    }
  }
  if (willPractice !== practices) {
    try {
      await apiFetch(`/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        body: willPractice
          ? { staffFunction: "profesional", honorific }
          : { staffFunction: "" },
      });
    } catch (err) {
      return failure(err, "No se pudo guardar quién pasa consulta.");
    }
    revalidatePath("/users");
  }
  return confirmSetupStepAction("team");
}

export interface ProposedType {
  name: string;
  durationMinutes: number;
}

// Los tipos propuestos que se han dejado marcados. Si se repite tras un fallo a
// medias, los que ya se crearon no se duplican.
export async function saveProposedTypesAction(
  proposed: ProposedType[],
): Promise<SetupStepState> {
  const types = proposed.map((type) => ({
    name: type.name.trim(),
    durationMinutes: type.durationMinutes,
  }));
  if (types.length === 0) return { error: "Deja al menos un tipo de cita." };
  if (types.some((type) => !type.name)) {
    return { error: "Indica el nombre de cada tipo de cita." };
  }
  if (
    types.some(
      ({ durationMinutes }) =>
        !Number.isInteger(durationMinutes) ||
        durationMinutes < 5 ||
        durationMinutes > 480,
    )
  ) {
    return { error: "La duración va de 5 a 480 minutos." };
  }
  try {
    const existing = await apiFetch<AppointmentType[]>(
      "/settings/appointment-types",
    );
    const key = (name: string) => name.toLocaleLowerCase("es");
    const names = new Set(existing.map((type) => key(type.name)));
    for (const type of types) {
      if (names.has(key(type.name))) continue;
      await apiFetch("/settings/appointment-types", {
        method: "POST",
        body: { ...type, practitionerIds: [], whatsapp: false },
      });
      names.add(key(type.name));
    }
  } catch (err) {
    return failure(err, "No se pudieron guardar los tipos de cita.");
  }
  revalidatePath("/appointments");
  return confirmSetupStepAction("appointment-types");
}

// Da por revisadas las listas que aún no lo estaban: a las demás se les
// conserva quién y cuándo las revisó.
export async function saveConsultationStepAction(
  pending: ("antecedentes" | "insurers")[],
): Promise<SetupStepState> {
  if (pending.length > 0) {
    try {
      await apiFetch("/settings/setup-status/reviews", {
        method: "PATCH",
        body: Object.fromEntries(pending.map((kind) => [kind, true])),
      });
    } catch (err) {
      return failure(err, "No se pudo guardar la revisión.");
    }
  }
  return confirmSetupStepAction("consultation");
}

// Hasta cuándo se busca hueco para la primera cita.
const FIRST_BOOKING_DAYS = 31;

// La Agenda en el primer día en que se puede dar una cita: terminar un domingo
// llevaba a «La clínica no atiende este día». Si no se puede saber, la de hoy.
async function firstBookingHref(): Promise<string> {
  const today = clinicDateInputValue(new Date().toISOString());
  const startOf = (dateKey: string) => clinicLocalToUtcIso(dateKey, "00:00");
  try {
    const [schedule, practitioners, defaults, appointments] = await Promise.all(
      [
        apiFetch<Schedule>("/settings/schedule"),
        getPractitionerOptions(),
        fetchAppointmentDefaults(),
        fetchAllAppointments(
          startOf(today),
          startOf(shiftDays(today, FIRST_BOOKING_DAYS)),
        ),
      ],
    );
    const first = firstDayWithSlots(
      Array.from({ length: FIRST_BOOKING_DAYS }, (_, i) => shiftDays(today, i)),
      {
        byDay: groupByClinicDay(appointments),
        schedule,
        practitionerIds: practitioners?.map(({ id }) => id),
      },
      defaults.defaultDurationMinutes,
    );
    if (first) return agendaHref(first.dateKey);
  } catch {
    // Elegir el día es una ayuda: sin ella también se puede dar la cita.
  }
  return "/appointments";
}

// Sale del asistente: para seguir otro día o porque ya está. Si no se pudo
// apuntar, se dice: entrar en Inicio lo volvería a abrir.
export async function leaveSetupAction(
  status: "later" | "done",
  destination: "/dashboard" | "/appointments" | "/settings/whatsapp-booking",
): Promise<SetupStepState> {
  try {
    await apiFetch("/settings/setup-status/assistant", {
      method: "PATCH",
      body: { status },
    });
  } catch (err) {
    return failure(err, "No se pudo salir del asistente. Inténtalo de nuevo.");
  }
  revalidatePath("/dashboard");
  redirect(
    destination === "/appointments" ? await firstBookingHref() : destination,
  );
}
