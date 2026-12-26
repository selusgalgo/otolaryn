import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";

// Una hora elegida en SlotPicker: todo lo que hace falta para dar una cita
// menos el paciente.
export interface Booking {
  dateKey: string;
  time: string;
  durationMinutes: number;
  // Quién puede atenderla: el profesional filtrado o, con «Todos», los que
  // están libres. null: rol profesional, la cita es siempre suya.
  practitioners: PractitionerOption[] | null;
  // Sin definir si hay varios libres y falta elegir.
  practitionerId?: string;
  // «Urgencia fuera de horario», pedida desde «Otra hora».
  outOfHoursUrgent?: boolean;
  // El tipo elegido del catálogo, si se eligió uno.
  appointmentTypeId?: string;
  appointmentTypeName?: string;
}

// Con un solo profesional no hay nada que elegir: «Todos» y él son lo mismo.
export function hasPractitionerChoice(
  practitioners: PractitionerOption[] | null | undefined,
  practitionerId?: string,
): boolean {
  if (practitioners == null) return false;
  return (
    practitioners.length !== 1 ||
    (practitionerId !== undefined && practitionerId !== practitioners[0].id)
  );
}

export function groupByClinicDay<T extends { scheduledAt: string }>(
  appointments: T[],
): Map<string, T[]> {
  const byDay = new Map<string, T[]>();
  for (const appointment of appointments) {
    const key = clinicDateInputValue(appointment.scheduledAt);
    const list = byDay.get(key);
    if (list) {
      list.push(appointment);
    } else {
      byDay.set(key, [appointment]);
    }
  }
  return byDay;
}
