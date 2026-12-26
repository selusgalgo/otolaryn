import { upgradeLegacyRow } from './legacy-rows';

describe('upgradeLegacyRow (copias anteriores a las migraciones)', () => {
  it('una consulta guardada antes de la firma pasa a «Anterior a la firma», nunca a firmada', () => {
    const row = upgradeLegacyRow('public.clinical_entries', {
      id: 'e1',
      author_user_id: 'u1',
      status: 'firmada',
    });
    expect(row.status).toBe('historica');
    expect(row.practitioner_user_id).toBe('u1');
  });

  it('una consulta ya con firma o un borrador se quedan como están', () => {
    const signed = upgradeLegacyRow('public.clinical_entries', {
      author_user_id: 'u1',
      practitioner_user_id: 'u2',
      status: 'firmada',
      signed_at: '2026-12-17T10:00:00.000Z',
    });
    expect(signed.status).toBe('firmada');
    expect(signed.practitioner_user_id).toBe('u2');

    const draft = upgradeLegacyRow('public.clinical_entries', {
      author_user_id: 'u1',
      status: 'borrador',
    });
    expect(draft.status).toBe('borrador');
  });

  it('alergias con texto pasan a registradas; sin texto, sin tocar', () => {
    expect(
      upgradeLegacyRow('public.patients', { drug_allergies: 'Penicilina' })
        .drug_allergies_status,
    ).toBe('registradas');
    expect(
      upgradeLegacyRow('public.patients', { drug_allergies: '  ' }),
    ).not.toHaveProperty('drug_allergies_status');
    expect(
      upgradeLegacyRow('public.patients', {
        drug_allergies: 'Penicilina',
        drug_allergies_status: 'sin_alergias',
      }).drug_allergies_status,
    ).toBe('sin_alergias');
  });

  it('no toca otras tablas', () => {
    const row = { status: 'firmada' };
    expect(upgradeLegacyRow('public.sepa_mandates', row)).toEqual({
      status: 'firmada',
    });
  });
});
