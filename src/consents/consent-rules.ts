import { passesConsultation } from '../iam/practitioner.util';
import { normalizeName, sha256Hex } from '../sepa/sepa-signing.util';

// Reglas de los consentimientos, en un solo sitio (ver PatientConsents1740600000000).

export const CONSENT_KINDS = [
  'informativa',
  'comunicaciones',
  'imagen',
  'procedimiento',
] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

export const CONSENT_KIND_LABELS: Record<ConsentKind, string> = {
  informativa: 'Cláusula informativa de protección de datos',
  comunicaciones: 'Comunicaciones',
  imagen: 'Uso de imágenes',
  procedimiento: 'Consentimiento informado',
};

export const SIGNER_TYPES = ['paciente', 'representante'] as const;
export type SignerType = (typeof SIGNER_TYPES)[number];

export const SIGNATURE_METHODS = ['trazo', 'nombre'] as const;
export type SignatureMethod = (typeof SIGNATURE_METHODS)[number];

interface Viewer {
  role: string;
  staffFunction?: string | null;
}

// Quién recoge (y revoca) cada tipo: la cláusula informativa, las
// comunicaciones y la imagen, cualquiera de la clínica (también recepción, que
// es quien recibe al paciente); el consentimiento informado de un
// procedimiento, solo quien pasa consulta.
export function canCollectConsent(kind: ConsentKind, user: Viewer): boolean {
  return kind !== 'procedimiento' || passesConsultation(user);
}

// Quién lee el texto firmado y descarga su PDF: todos, salvo el de un
// procedimiento para recepción, que tampoco lee el contenido clínico de las
// consultas (ve que existe, no qué dice).
export function canReadConsent(kind: ConsentKind, user: Viewer): boolean {
  return kind !== 'procedimiento' || user.role !== 'recepcion';
}

// Solo las autorizaciones (comunicaciones, imagen) admiten «No acepta»: la
// cláusula informativa se firma como recibida y un procedimiento no se
// consiente «en contra».
export function allowsRefusal(kind: ConsentKind): boolean {
  return kind === 'comunicaciones' || kind === 'imagen';
}

// Huella del documento firmado: SHA-256 del título y el texto tal como se
// enseñaron, separados por una línea en blanco. Con la copia que guarda cada
// firma se puede volver a calcular y comprobar.
export function consentDocumentHash(title: string, body: string): string {
  return sha256Hex(`${title}\n\n${body}`);
}

const PNG_PREFIX = 'data:image/png;base64,';
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// El mismo tope que la base de datos (unos 300 KB de imagen).
export const MAX_SIGNATURE_PNG_LENGTH = 400_000;

// El trazo llega del lienzo de la web como data URL PNG.
export function isSignaturePng(dataUrl: string): boolean {
  if (
    !dataUrl.startsWith(PNG_PREFIX) ||
    dataUrl.length > MAX_SIGNATURE_PNG_LENGTH
  )
    return false;
  const base64 = dataUrl.slice(PNG_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  const bytes = Buffer.from(base64, 'base64');
  return (
    bytes.length > PNG_MAGIC.length && bytes.subarray(0, 8).equals(PNG_MAGIC)
  );
}

// Firmar escribiendo el nombre: tiene que ser el de quien firma, sin tener en
// cuenta mayúsculas, tildes ni espacios de más (como la firma SEPA).
export function typedNameMatches(typed: string, signerName: string): boolean {
  const normalized = normalizeName(typed);
  return normalized.length > 0 && normalized === normalizeName(signerName);
}
