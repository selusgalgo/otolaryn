import { apiFetch } from "@/lib/api";
import type { AppointmentDefaults, AppointmentType } from "@/lib/types";

// Las duraciones de Configuración → Citas. Si no se pueden leer (un fallo de
// red), las de una clínica recién creada: no impiden dar la cita. Fuera de
// actions/appointments.ts porque solo la usa el servidor.
export async function fetchAppointmentDefaults(): Promise<AppointmentDefaults> {
  try {
    return await apiFetch<AppointmentDefaults>(
      "/settings/appointment-defaults",
    );
  } catch {
    return { defaultDurationMinutes: 30, durationOptions: [15, 30, 45, 60] };
  }
}

// El catálogo de tipos de cita (a un profesional, solo los que atiende). Si no
// se puede leer, la cita se da sin tipo.
export async function fetchAppointmentTypes(): Promise<AppointmentType[]> {
  try {
    return await apiFetch<AppointmentType[]>("/settings/appointment-types");
  } catch {
    return [];
  }
}
