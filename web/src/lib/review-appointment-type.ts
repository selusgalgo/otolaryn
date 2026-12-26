import type { AppointmentType } from "@/lib/types";

function normalize(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

// El tipo «Revisión» de la clínica, para proponerlo al dar la próxima cita
// tras firmar. Los tipos los escribe cada clínica: si no hay uno claro que
// atienda ese profesional, no se propone ninguno.
export function reviewAppointmentType(
  types: AppointmentType[],
  practitionerId: string | null | undefined,
): AppointmentType | undefined {
  const reviews = types.filter(
    (type) =>
      normalize(type.name).startsWith("revision") &&
      (type.practitionerIds.length === 0 ||
        (!!practitionerId && type.practitionerIds.includes(practitionerId))),
  );
  return (
    reviews.find((type) => normalize(type.name) === "revision") ??
    (reviews.length === 1 ? reviews[0] : undefined)
  );
}
