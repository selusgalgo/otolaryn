import type { ClinicalEntry } from "@/lib/types";

type People = Pick<
  ClinicalEntry,
  | "authorUserId"
  | "authorName"
  | "practitionerUserId"
  | "practitionerName"
  | "practitionerHonorific"
>;

// Quién figura en una consulta. Desde la fase 1 hay dos personas:
//   - el profesional responsable (siempre alguien que pasa consulta), que es
//     el "doctor" de la consulta en la ficha, el panel, Inicio y el PDF;
//   - quien la escribió, que solo se menciona si es otra persona
//     («Escrita por …»), sin tratamiento porque puede no ser médico.
// Las consultas anteriores tienen como responsable a su autor (migración).

// null: un borrador que aún no tiene responsable.
export function responsibleLabel(entry: People): string | null {
  if (!entry.practitionerName) return null;
  return `${entry.practitionerHonorific ?? "Dr."} ${entry.practitionerName}`.trim();
}

export function writtenByLabel(entry: People): string | null {
  if (!entry.authorName) return null;
  if (entry.practitionerUserId === entry.authorUserId) return null;
  return `Escrita por ${entry.authorName}`;
}

// Puede continuar y firmar un borrador quien lo escribe o su responsable (la
// API aplica la misma regla: canWriteDraft).
export function canWriteDraft(
  entry: Pick<ClinicalEntry, "authorUserId" | "practitionerUserId">,
  userId: string | undefined,
): boolean {
  if (!userId) return false;
  return entry.authorUserId === userId || entry.practitionerUserId === userId;
}
