import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { responsibleLabel } from "@/lib/consultation-people";
import type { ClinicalEntry } from "@/lib/types";

type Signable = Pick<
  ClinicalEntry,
  | "status"
  | "signedAt"
  | "practitionerUserId"
  | "practitionerName"
  | "practitionerHonorific"
  | "authorUserId"
  | "authorName"
>;

// Cómo consta el cierre de una consulta (fase 2):
//   - firmada: «Firmada por Dra. X el 17/12/2026 a las 10:30». Firma siempre
//     su responsable (la base de datos lo exige), así que el nombre es el suyo;
//   - anterior a la firma: las que había antes de la fase 2. Están cerradas
//     igual, pero nunca se presentan como firmadas ni con un firmante;
//   - borrador: null (se muestra con DraftBadge).
export function signatureLabel(entry: Signable): string | null {
  if (entry.status === "historica") return "Anterior a la firma";
  if (entry.status !== "firmada" || !entry.signedAt) return null;
  const who = responsibleLabel(entry) ?? "su profesional responsable";
  const day = formatInClinicTimeZone(entry.signedAt, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const time = formatInClinicTimeZone(entry.signedAt, {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `Firmada por ${who} el ${day} a las ${time}`;
}

// Quién puede cambiar el profesional responsable de un borrador desde el
// formulario (la API aplica la misma regla): quien lo escribe, mientras no se
// haya reasignado. Reasignado, solo cambia con otra reasignación, que queda
// registrada. Devuelve el porqué cuando el selector va bloqueado.
export function responsibleLockHint(
  draft: Pick<ClinicalEntry, "practitionerUserId" | "authorUserId">,
  { meId, reassigned }: { meId: string | null; reassigned: boolean },
): string | undefined {
  if (!draft.practitionerUserId) return undefined;
  if (reassigned) {
    return "Un administrador la reasignó: para cambiar otra vez el responsable, hay que volver a reasignarla.";
  }
  if (draft.authorUserId !== meId) {
    return "Lo eligió quien escribe la consulta. Si tiene que firmarla otra persona, un administrador puede reasignarla.";
  }
  return undefined;
}

// Tras firmar se ofrece dar la próxima cita, a quien firma sea cual sea su
// rol: un profesional no recibe lista de profesionales (se cita consigo
// mismo), así que eso no puede decidir si sale el aviso.
export function offerNextAppointment(
  justSigned: string | undefined,
  entry: Pick<ClinicalEntry, "status">,
): boolean {
  return justSigned === "1" && entry.status === "firmada";
}
