import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { hoursOutsideClinic } from "@/lib/schedule-summary";
import type {
  DaySchedule,
  PractitionerSchedule,
  SchedulePeriodDetail,
} from "@/lib/types";

const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

// Debajo del horario de la clínica: a quién se le han quedado horas fuera al
// recortarlo. Cuáles son se dice en su línea de «Horario por profesional».
export function OutsideClinicHoursNotice({
  practitioners,
  schedules,
  periods,
  clinicDays,
}: {
  practitioners: { id: string; name: string }[];
  schedules: PractitionerSchedule[];
  periods: SchedulePeriodDetail[];
  clinicDays: DaySchedule[];
}) {
  const names = practitioners
    .filter(({ id }) =>
      [...schedules, ...periods].some(
        (s) =>
          s.practitionerId === id &&
          hoursOutsideClinic(s.days, clinicDays).length > 0,
      ),
    )
    .map((p) => p.name);
  return (
    // Siempre en la página, para que se anuncie al aparecer tras guardar.
    <div role="status">
      {names.length > 0 && (
        <p className="mt-4 max-w-2xl rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <ExclamationTriangleIcon
            className="mr-2 inline size-4 align-text-bottom"
            aria-hidden
          />
          {listFormat.format(names)} {names.length === 1 ? "tiene" : "tienen"}{" "}
          horas propias fuera de este horario. A esas horas no se{" "}
          {names.length === 1 ? "le" : "les"} puede dar cita. Las tienes en{" "}
          <a href="#practitioner-schedules" className="font-medium underline">
            Horario por profesional
          </a>
          .
        </p>
      )}
    </div>
  );
}
