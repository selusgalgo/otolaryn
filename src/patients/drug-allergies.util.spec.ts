import { BadRequestException } from '@nestjs/common';
import {
  applyDrugAllergiesChange,
  type DrugAllergiesFields,
} from './drug-allergies.util';

const NOW = new Date('2026-12-17T09:00:00Z');
const EARLIER = new Date('2026-01-01T09:00:00Z');

function patient(
  overrides: Partial<DrugAllergiesFields> = {},
): DrugAllergiesFields {
  return {
    drugAllergies: null,
    drugAllergiesStatus: 'sin_preguntar',
    drugAllergiesReviewedAt: null,
    drugAllergiesReviewedBy: null,
    ...overrides,
  };
}

// Aplica un cambio como lo hace el servicio: `before` es el paciente tal como
// estaba y `incoming`, lo que llega en la petición.
function change(
  before: DrugAllergiesFields,
  incoming: Partial<DrugAllergiesFields>,
  requested?: DrugAllergiesFields['drugAllergiesStatus'],
): DrugAllergiesFields {
  const after = { ...before, ...incoming };
  applyDrugAllergiesChange(after, before, requested, 'user-1', NOW);
  return after;
}

describe('applyDrugAllergiesChange', () => {
  it('un paciente nuevo sin alergias queda «Sin preguntar»', () => {
    expect(change(patient(), {})).toEqual(patient());
  });

  it('escribir alergias las deja registradas, con fecha y autor', () => {
    expect(change(patient(), { drugAllergies: '  Penicilina ' })).toEqual({
      drugAllergies: 'Penicilina',
      drugAllergiesStatus: 'registradas',
      drugAllergiesReviewedAt: NOW,
      drugAllergiesReviewedBy: 'user-1',
    });
  });

  it('«Sin alergias conocidas» guarda la fecha y quién lo comprobó', () => {
    expect(change(patient(), {}, 'sin_alergias')).toEqual({
      drugAllergies: null,
      drugAllergiesStatus: 'sin_alergias',
      drugAllergiesReviewedAt: NOW,
      drugAllergiesReviewedBy: 'user-1',
    });
  });

  it('no deja marcar «Sin alergias conocidas» con alergias escritas', () => {
    const registered = patient({
      drugAllergies: 'Penicilina',
      drugAllergiesStatus: 'registradas',
    });
    expect(() => change(registered, {}, 'sin_alergias')).toThrow(
      BadRequestException,
    );
    expect(() =>
      change(patient(), { drugAllergies: 'AAS' }, 'sin_alergias'),
    ).toThrow(BadRequestException);
  });

  it('borrar las alergias y marcar «Sin alergias conocidas» a la vez sí vale', () => {
    const registered = patient({
      drugAllergies: 'Penicilina',
      drugAllergiesStatus: 'registradas',
    });
    expect(
      change(registered, { drugAllergies: null }, 'sin_alergias')
        .drugAllergiesStatus,
    ).toBe('sin_alergias');
  });

  it('borrar el texto de unas alergias registradas vuelve a «Sin preguntar»', () => {
    const registered = patient({
      drugAllergies: 'Penicilina',
      drugAllergiesStatus: 'registradas',
      drugAllergiesReviewedAt: EARLIER,
      drugAllergiesReviewedBy: 'user-0',
    });
    expect(change(registered, { drugAllergies: '   ' })).toEqual(patient());
  });

  it('guardar la ficha con el campo vacío no quita «Sin alergias conocidas»', () => {
    const checked = patient({
      drugAllergiesStatus: 'sin_alergias',
      drugAllergiesReviewedAt: EARLIER,
      drugAllergiesReviewedBy: 'user-0',
    });
    expect(change(checked, { drugAllergies: null })).toEqual(checked);
  });

  it('volver a guardar el mismo texto no cambia la fecha ni el autor', () => {
    const registered = patient({
      drugAllergies: 'Penicilina',
      drugAllergiesStatus: 'registradas',
      drugAllergiesReviewedAt: EARLIER,
      drugAllergiesReviewedBy: 'user-0',
    });
    expect(change(registered, { drugAllergies: 'Penicilina' })).toEqual(
      registered,
    );
  });

  it('escribir alergias a un paciente «Sin alergias conocidas» las registra', () => {
    const checked = patient({
      drugAllergiesStatus: 'sin_alergias',
      drugAllergiesReviewedAt: EARLIER,
      drugAllergiesReviewedBy: 'user-0',
    });
    expect(change(checked, { drugAllergies: 'Látex' })).toMatchObject({
      drugAllergiesStatus: 'registradas',
      drugAllergiesReviewedAt: NOW,
    });
  });

  it('«Sin preguntar» deshace un «Sin alergias conocidas» por error', () => {
    const checked = patient({
      drugAllergiesStatus: 'sin_alergias',
      drugAllergiesReviewedAt: EARLIER,
      drugAllergiesReviewedBy: 'user-0',
    });
    expect(change(checked, {}, 'sin_preguntar')).toEqual(patient());
  });

  it('pedir «registradas» sin texto es un error', () => {
    expect(() => change(patient(), {}, 'registradas')).toThrow(
      'Escribe las alergias del paciente.',
    );
  });
});
