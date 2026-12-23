import type { PatientConsent } from '../consents/entities/patient-consent.entity';
import type { Patient } from '../patients/entities/patient.entity';
import {
  buildConsentPdf,
  consentPdfFilename,
  formatClinicDateTime,
} from './consent-pdf.util';

const patient = {
  id: 'p1',
  firstName: 'Lucía',
  lastName: 'Martín',
  documentId: '12345678Z',
} as Patient;
const clinic = {
  name: 'Clínica Prueba',
  tagline: null,
  address: 'Calle Mayor 1',
  phone: '910000000',
  taxId: null,
  email: null,
  website: null,
  healthRegistryNumber: null,
  logo: null,
};
const base = {
  id: 'c1',
  kind: 'informativa',
  title: 'Información sobre protección de datos',
  body: 'Texto que escribió la clínica.',
  templateVersion: 3,
  documentSha256: 'a'.repeat(64),
  accepted: true,
  signerType: 'paciente',
  signerName: 'Lucía Martín',
  representativeRelation: null,
  signatureMethod: 'nombre',
  signaturePng: null,
  typedName: 'lucia martin',
  collectedByName: 'Nuria Serra',
  signedAt: new Date('2026-12-23T09:05:00Z'),
  revokedAt: null,
  revokedByName: null,
} as unknown as PatientConsent;

const text = (consent: PatientConsent) =>
  JSON.stringify(buildConsentPdf({ clinic, patient, consent }).content);

describe('buildConsentPdf', () => {
  it('lleva el texto firmado, quién firmó, cuándo, quién lo recogió y la huella', () => {
    const out = text(base);
    expect(out).toContain('Texto que escribió la clínica.');
    expect(out).toContain('Versión 3');
    // «Firmado por», no «Firma»: es quien firma, no la firma.
    expect(out).toContain('"Firmado por: "');
    expect(out).toContain('Lucía Martín (el propio paciente)');
    expect(out).toContain('23/12/2026, 10:05');
    expect(out).toContain('Nuria Serra');
    expect(out).toContain('a'.repeat(64));
    expect(out).toContain('«lucia martin»');
    expect(out).not.toContain('REVOCADO');
    // La cláusula informativa no lleva «Acepta / No acepta».
    expect(out).not.toContain('ACEPTA');
  });

  it('pone la imagen del trazo y al representante', () => {
    const def = buildConsentPdf({
      clinic,
      patient,
      consent: {
        ...base,
        signatureMethod: 'trazo',
        typedName: null,
        signaturePng: 'data:image/png;base64,iVBORw0KGgo=',
        signerType: 'representante',
        signerName: 'Ana Martín',
        representativeRelation: 'Madre',
      },
    });
    const out = JSON.stringify(def.content);
    expect(out).toContain('"image":"data:image/png;base64,iVBORw0KGgo="');
    expect(out).toContain('Ana Martín, en representación del paciente (Madre)');
  });

  it('dice si no acepta y si está revocado', () => {
    const out = text({
      ...base,
      kind: 'comunicaciones',
      accepted: false,
      revokedAt: new Date('2026-12-24T16:30:00Z'),
      revokedByName: 'Elena Ruiz',
    });
    expect(out).toContain('NO ACEPTA');
    expect(out).toContain('REVOCADO el 24/12/2026, 17:30');
    expect(out).toContain('Elena Ruiz');
  });

  it('el nombre del archivo dice de qué paciente y qué documento es', () => {
    expect(
      consentPdfFilename(
        { id: 'p1', legacyId: '1234' },
        { title: 'Información sobre protección de datos' },
      ),
    ).toBe('consentimiento-1234-informacion-sobre-proteccion-de-datos.pdf');
    expect(
      consentPdfFilename({ id: 'p1', legacyId: null }, { title: '«Fotos» ñ' }),
    ).toBe('consentimiento-p1-fotos-n.pdf');
    expect(
      consentPdfFilename({ id: 'p1', legacyId: null }, { title: '¡¿?!' }),
    ).toBe('consentimiento-p1.pdf');
  });

  it('formatea en la hora de Madrid', () => {
    expect(formatClinicDateTime(new Date('2026-07-01T22:30:00Z'))).toBe(
      '02/07/2026, 00:30',
    );
  });
});
