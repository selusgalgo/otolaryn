import type { AppointmentDefaults } from "@/lib/types";

// Los mismos límites que valida la API (CreateAppointmentDto y
// UpdateAppointmentDefaultsDto).
export const MIN_DURATION = 5;
export const MAX_DURATION = 480;
export const MAX_DURATION_OPTIONS = 8;

export function isValidDuration(minutes: number): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= MIN_DURATION &&
    minutes <= MAX_DURATION
  );
}

export function appointmentDefaultsFromFormData(
  formData: FormData,
): AppointmentDefaults {
  return {
    defaultDurationMinutes: Number(formData.get("defaultDurationMinutes")),
    durationOptions: formData.getAll("durationOptions").map(Number),
  };
}
