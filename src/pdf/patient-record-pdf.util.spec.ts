import {
  PATIENT_RECORD_SECTIONS,
  parsePatientRecordSections,
} from './patient-record-pdf.util';

const sections = (raw: string | undefined, role: string) => [
  ...parsePatientRecordSections(raw, role),
];

describe('parsePatientRecordSections', () => {
  it('sin elegir nada, imprime todo a médicos y administradores', () => {
    for (const role of ['admin', 'profesional']) {
      expect(sections(undefined, role)).toEqual([...PATIENT_RECORD_SECTIONS]);
    }
    expect(sections('consultas,nada', 'profesional')).toEqual(['consultas']);
  });

  it('recepción nunca imprime consultas ni antecedentes, aunque los pida', () => {
    const allowed = ['datos', 'alergias', 'historia'];
    expect(sections(undefined, 'recepcion')).toEqual(allowed);
    expect(sections('consultas', 'recepcion')).toEqual(allowed);
    expect(
      sections('datos,antecedentesPersonales,consultas', 'recepcion'),
    ).toEqual(['datos']);
  });
});
