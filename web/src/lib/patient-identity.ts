import { formatPhone } from "@/lib/phone";
import type { Patient } from "@/lib/types";
import { calculateAge, formatDocumentId, formatLegacyId } from "@/lib/utils";

// Nº de historia, edad, documento y teléfono(s) en una línea bajo el nombre:
// es lo que distingue a dos pacientes con el mismo nombre al elegir uno. Lo
// que falta no sale (antes, un documento vacío dejaba un «-» suelto).
export function patientIdentityLine(
  p: Pick<Patient, "documentId" | "phone" | "phone2"> &
    Partial<Pick<Patient, "legacyId" | "dateOfBirth">>,
): string {
  const phones = [p.phone, p.phone2]
    .filter((phone): phone is string => !!phone)
    .map(formatPhone)
    .join(" / ");
  const age = p.dateOfBirth ? calculateAge(p.dateOfBirth) : NaN;
  const document = formatDocumentId(p.documentId);
  return [
    p.legacyId && `Nº ${formatLegacyId(p.legacyId)}`,
    Number.isFinite(age) && (age === 1 ? "1 año" : `${age} años`),
    document !== "-" && document,
    phones && `Tel. ${phones}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface NewPatientPrefill {
  firstName?: string;
  lastName?: string;
  documentId?: string;
  phone?: string;
}

// Lo escrito en el buscador, llevado al campo que le toca de la ficha nueva:
// un teléfono, un documento o, si no, nombre y apellidos.
export function newPatientFromQuery(query: string): NewPatientPrefill {
  const text = query.trim();
  if (/^\+?[\d\s().-]{6,}$/.test(text)) return { phone: text };
  if (/\d/.test(text)) return { documentId: text.slice(0, 20) };
  const [firstName, ...rest] = text.split(/\s+/);
  return { firstName, lastName: rest.join(" ") };
}

// El primer obligatorio sin rellenar de la ficha nueva, para llevar ahí el
// cursor al abrirla (con el nombre ya puesto desde el buscador, el teléfono).
export function firstMissingField(
  identity: NewPatientPrefill,
): "firstName" | "lastName" | "phone" {
  if (!identity.firstName?.trim()) return "firstName";
  if (!identity.lastName?.trim()) return "lastName";
  if (!identity.phone?.trim()) return "phone";
  return "firstName";
}
