import { formatInClinicTimeZone } from "@/lib/clinic-time";
import type { AccessLogRow, ConsentKind } from "@/lib/types";

// Mismo orden y nombres que la API (src/consents/consent-rules.ts).
export const CONSENT_KINDS: ConsentKind[] = [
  "informativa",
  "comunicaciones",
  "imagen",
  "procedimiento",
];

export const CONSENT_KIND_LABELS: Record<ConsentKind, string> = {
  informativa: "Cláusula informativa de protección de datos",
  comunicaciones: "Comunicaciones",
  imagen: "Uso de imágenes",
  procedimiento: "Consentimiento informado",
};

// Para elegir el tipo al escribir un texto en Configuración.
export const CONSENT_KIND_HINTS: Record<ConsentKind, string> = {
  informativa:
    "Lo que la clínica hace con los datos del paciente. La recoge cualquiera de la clínica.",
  comunicaciones:
    "Si autoriza a recibir avisos o publicidad. Admite «No acepta». La recoge cualquiera.",
  imagen:
    "Si autoriza el uso de fotos o vídeos. Admite «No acepta». La recoge cualquiera.",
  procedimiento:
    "Consentimiento informado de una intervención o prueba. Solo lo recoge quien pasa consulta.",
};

// Solo las autorizaciones admiten «No acepta» (la API lo comprueba igual).
export function allowsRefusal(kind: ConsentKind): boolean {
  return kind === "comunicaciones" || kind === "imagen";
}

// "23/12/2026", en la hora de la clínica y con el año completo.
export function formatConsentDate(iso: string): string {
  return formatInClinicTimeZone(iso, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

// "23/12/2026, 10:05".
export function formatConsentDateTime(iso: string): string {
  return formatInClinicTimeZone(iso, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

const PDF_LABELS: Record<NonNullable<AccessLogRow["detail"]>, string> = {
  ficha: "de la ficha",
  tratamiento: "del tratamiento",
  informe: "del informe",
  consentimiento: "de un consentimiento",
};

// Qué hizo, en una frase: «Abrió la ficha», «Abrió la consulta del
// 12/12/2026», «Descargó el PDF del tratamiento de la consulta del…».
export function describeAccess(row: AccessLogRow): string {
  const visit = row.visitDate ? ` del ${formatConsentDate(row.visitDate)}` : "";
  if (row.action === "ficha") return "Abrió la ficha";
  if (row.action === "consulta") return `Abrió la consulta${visit}`;
  const what = row.detail ? PDF_LABELS[row.detail] : "de un documento";
  const ofVisit = row.clinicalEntryId && visit ? ` de la consulta${visit}` : "";
  return `Descargó o imprimió el PDF ${what}${ofVisit}`;
}
