// Estado de una consulta (migraciones ClinicalEntryDraft y
// ClinicalEntrySigning):
//   - 'borrador': se está escribiendo; solo la ven su autor, su responsable y
//     los administradores.
//   - 'firmada': firmada por su profesional responsable, con fecha y hora. No
//     se edita, no se reasigna ni se elimina: los cambios van en adendas.
//   - 'historica': «Anterior a la firma», las consultas que ya existían antes
//     de la firma (y las importadas). Igual de cerradas, pero sin firmante.
// Firmadas e históricas son las que cuentan en la historia clínica.
export type ClinicalEntryStatus = 'borrador' | 'firmada' | 'historica';

// Consulta cerrada: firmada o anterior a la firma. Ya no se edita ni se borra.
export function isClosedEntry(entry: { status: ClinicalEntryStatus }): boolean {
  return entry.status !== 'borrador';
}

// Un borrador con contenido clínico no caduca nunca: se queda hasta que su
// autor lo firma o alguien lo descarta, y mientras tanto sale en Inicio. Solo
// se borran solos los borradores vacíos (sin texto en ningún campo y sin
// adjuntos) que llevan este tiempo sin tocarse — ver
// ClinicalEntryDraftsPurgeService.
export const EMPTY_DRAFT_TTL_DAYS = 10;

// Campos de texto de la consulta. Basta con que uno tenga algo para que el
// borrador cuente como contenido clínico y no se borre nunca solo.
const DRAFT_TEXT_COLUMNS = [
  'chief_complaint',
  'examination_findings',
  'evolution',
  'diagnosis',
  'treatment',
  'report',
  'follow_up_notes',
  'referring_doctor',
] as const;

// Condición SQL "este campo está vacío": nulo, o solo etiquetas HTML del editor
// (<p></p>, <br>), espacios o &nbsp;. Así un editor que se abrió y se dejó en
// blanco no cuenta como contenido, y cualquier letra sí.
function blankSql(column: string): string {
  return `coalesce(regexp_replace(regexp_replace(${column}, '<[^>]*>', '', 'g'), '(&nbsp;|&#160;|\\s|\\u00a0)+', '', 'g'), '') = ''`;
}

// Condición SQL "el borrador de alias `alias` no tiene contenido clínico": todos
// los campos de texto en blanco y ningún adjunto.
export function draftHasNoContentSql(alias: string): string {
  const blanks = DRAFT_TEXT_COLUMNS.map((c) => blankSql(`${alias}.${c}`));
  return `(${blanks.join(' AND ')} AND NOT EXISTS (SELECT 1 FROM public.clinical_entry_attachments a WHERE a.clinical_entry_id = ${alias}.id))`;
}

// Un borrador lo ven quien lo escribe, su profesional responsable y los
// administradores; nadie más (ni otros profesionales ni recepción).
export function canSeeDraft(
  entry: { authorUserId: string; practitionerUserId: string | null },
  viewer: { userId: string; role: string },
): boolean {
  return (
    viewer.role === 'admin' ||
    entry.authorUserId === viewer.userId ||
    entry.practitionerUserId === viewer.userId
  );
}

// Escribir en un borrador (autoguardado, adjuntos): quien lo escribe o su
// profesional responsable. Firmarlo, solo el responsable (canSignDraft).
export function canWriteDraft(
  entry: { authorUserId: string; practitionerUserId: string | null },
  userId: string,
): boolean {
  return entry.authorUserId === userId || entry.practitionerUserId === userId;
}
