import { BadRequestException } from '@nestjs/common';

// Estado de las alergias medicamentosas (PatientDrugAllergiesStatus1739500000000):
//   - 'registradas':  hay texto en drugAllergies;
//   - 'sin_alergias': alguien comprobó que no tiene alergias conocidas;
//   - 'sin_preguntar': no consta nada.
export const DRUG_ALLERGIES_STATUSES = [
  'sin_preguntar',
  'sin_alergias',
  'registradas',
] as const;
export type DrugAllergiesStatus = (typeof DRUG_ALLERGIES_STATUSES)[number];

export interface DrugAllergiesFields {
  drugAllergies: string | null;
  drugAllergiesStatus: DrugAllergiesStatus;
  drugAllergiesReviewedAt: Date | null;
  drugAllergiesReviewedBy: string | null;
}

// Deja coherentes el texto y el estado de las alergias de `patient` después de
// aplicarle un cambio (alta, edición o importación). `before` es cómo estaban
// antes del cambio; `requested`, el estado que se pidió expresamente (si se
// pidió). Lo usan todos los caminos que escriben el paciente, y la BD lo
// comprueba además con patients_drug_allergies_status_check.
//
//   - Con texto: 'registradas'. Si el texto cambia, se anota cuándo y quién.
//   - «Sin alergias conocidas» solo sin texto: para pasar de alergias
//     registradas a ninguna hay que borrarlas antes (o en la misma petición).
//     Un clic no puede tapar unas alergias escritas.
//   - Borrar el texto de unas alergias registradas las deja en 'sin_preguntar'
//     (no se sabe si no tiene o si falta el dato).
//   - Guardar la ficha entera con el campo vacío no cambia nada: un paciente
//     «Sin alergias conocidas» lo sigue siendo.
export function applyDrugAllergiesChange(
  patient: DrugAllergiesFields,
  before: Pick<DrugAllergiesFields, 'drugAllergies' | 'drugAllergiesStatus'>,
  requested: DrugAllergiesStatus | undefined,
  reviewerId: string | null,
  now: Date = new Date(),
): void {
  const text = (patient.drugAllergies ?? '').trim();
  patient.drugAllergies = text || null;
  const previousText = (before.drugAllergies ?? '').trim();

  const mark = (status: DrugAllergiesStatus, reviewed: boolean) => {
    patient.drugAllergiesStatus = status;
    patient.drugAllergiesReviewedAt = reviewed ? now : null;
    patient.drugAllergiesReviewedBy = reviewed ? reviewerId : null;
  };

  if (requested === 'sin_alergias' || requested === 'sin_preguntar') {
    if (text) {
      throw new BadRequestException(
        requested === 'sin_alergias'
          ? 'El paciente tiene alergias escritas: bórralas antes de marcar «Sin alergias conocidas».'
          : 'El paciente tiene alergias escritas: bórralas antes de marcarlas como «Sin preguntar».',
      );
    }
    mark(requested, requested === 'sin_alergias');
    return;
  }
  if (requested === 'registradas' && !text) {
    throw new BadRequestException('Escribe las alergias del paciente.');
  }

  if (text) {
    if (before.drugAllergiesStatus !== 'registradas' || text !== previousText) {
      mark('registradas', true);
    } else {
      patient.drugAllergiesStatus = 'registradas';
    }
    return;
  }
  if (before.drugAllergiesStatus === 'registradas') {
    mark('sin_preguntar', false);
  }
}
