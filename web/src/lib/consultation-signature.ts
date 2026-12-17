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
