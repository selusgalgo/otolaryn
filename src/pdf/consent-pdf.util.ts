import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { allowsRefusal, CONSENT_KIND_LABELS } from '../consents/consent-rules';
import type { PatientConsent } from '../consents/entities/patient-consent.entity';
import type { Patient } from '../patients/entities/patient.entity';
import { CLINIC_TIME_ZONE } from '../shared/clinic-time.util';
import { clinicHeader, type ClinicProfileData } from './clinic-header.util';

export interface ConsentPdfData {
  clinic: ClinicProfileData;
  patient: Patient;
  consent: PatientConsent;
}

// "23/12/2026, 10:05", en la hora de la clínica y con el año completo (es un
// documento que se guarda años).
export function formatClinicDateTime(value: Date): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: CLINIC_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(value);
}

function line(label: string, value: string): Content {
  return {
    text: [{ text: `${label}: `, bold: true }, value],
    fontSize: 10,
    margin: [0, 0, 0, 3],
  };
}

// El documento firmado tal como se firmó: el texto de la copia que guarda la
// firma (no el de Configuración, que puede haber cambiado), quién firmó,
// cómo, cuándo, quién lo recogió y la huella del texto. Si se revocó, lo dice
// arriba.
export function buildConsentPdf(data: ConsentPdfData): TDocumentDefinitions {
  const { clinic, patient, consent } = data;
  const patientName = `${patient.firstName} ${patient.lastName}`;

  const signer =
    consent.signerType === 'representante'
      ? `${consent.signerName}, en representación del paciente (${consent.representativeRelation ?? 'representante'})`
      : `${consent.signerName} (el propio paciente)`;

  const signature: Content[] =
    consent.signatureMethod === 'trazo' && consent.signaturePng
      ? [
          {
            image: consent.signaturePng,
            fit: [220, 90],
            margin: [0, 4, 0, 4],
          },
        ]
      : [
          {
            text: `Firmado escribiendo su nombre («${consent.typedName ?? ''}») y marcando que ha leído el documento.`,
            fontSize: 10,
            italics: true,
            margin: [0, 4, 0, 4],
          },
        ];

  return {
    info: { title: `${consent.title} — ${patientName}` },
    content: [
      ...clinicHeader(clinic),
      ...(consent.revokedAt
        ? [
            {
              text: `REVOCADO el ${formatClinicDateTime(consent.revokedAt)}${consent.revokedByName ? `. Recogió la revocación: ${consent.revokedByName}` : ''}.`,
              bold: true,
              color: '#b91c1c',
              fontSize: 11,
              margin: [0, 0, 0, 10],
            } as Content,
          ]
        : []),
      {
        text: consent.title,
        fontSize: 14,
        bold: true,
        alignment: 'center',
        margin: [0, 6, 0, 2],
      },
      {
        text: `${CONSENT_KIND_LABELS[consent.kind]} · Versión ${consent.templateVersion}`,
        fontSize: 9,
        color: '#555555',
        alignment: 'center',
        margin: [0, 0, 0, 12],
      },
      line('Paciente', patientName),
      ...(patient.documentId ? [line('DNI', patient.documentId)] : []),
      {
        text: consent.body,
        fontSize: 10,
        lineHeight: 1.25,
        margin: [0, 10, 0, 14],
      },
      ...(allowsRefusal(consent.kind)
        ? [
            {
              text: consent.accepted ? 'ACEPTA' : 'NO ACEPTA',
              bold: true,
              fontSize: 12,
              margin: [0, 0, 0, 10],
            } as Content,
          ]
        : []),
      { text: 'Firma', bold: true, fontSize: 11, margin: [0, 4, 0, 2] },
      ...signature,
      line('Firmado por', signer),
      line(
        'Fecha y hora',
        `${formatClinicDateTime(consent.signedAt)} (hora de Madrid)`,
      ),
      line('Recogida por', consent.collectedByName),
      {
        text: `Huella del texto firmado (SHA-256): ${consent.documentSha256}`,
        fontSize: 7,
        color: '#555555',
        margin: [0, 10, 0, 0],
      },
    ],
  };
}

// «consentimiento-1234-proteccion-de-datos.pdf»: el número del paciente
// (como los demás PDF) y el documento, para distinguirlos al guardarlos.
// Solo letras sin tilde, cifras y guiones: va en una cabecera HTTP.
export function consentPdfFilename(
  patient: Pick<Patient, 'id' | 'legacyId'>,
  consent: Pick<PatientConsent, 'title'>,
): string {
  const slug = consent.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return `consentimiento-${patient.legacyId ?? patient.id}${slug ? `-${slug}` : ''}.pdf`;
}
