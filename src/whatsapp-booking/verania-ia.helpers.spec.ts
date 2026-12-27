import {
  appointmentNote,
  canonicalPhone,
  dayLabel,
  isConfirmation,
  isValidSpanishPhone,
  madridIso,
  matchVisitType,
  parseSlotStart,
  pickSlots,
  sameName,
  splitFullName,
} from './verania-ia.helpers';

describe('Verania IA helpers', () => {
  it('solo acepta un sí claro del paciente como confirmación', () => {
    for (const yes of [
      'Sí',
      'si, confirma',
      'Vale',
      'sí por favor',
      'OK',
      'Confirmo',
      'de acuerdo',
      'Perfecto, gracias',
    ])
      expect(isConfirmation(yes)).toBe(true);
    for (const no of [
      'El lunes a las 17:30. Me llamo Pedro Gómez',
      'Sanitas',
      'siguiente semana',
      'okupado',
      'no',
      '',
    ])
      expect(isConfirmation(no)).toBe(false);
  });

  it('normaliza teléfonos españoles e internacionales', () => {
    expect(canonicalPhone('612 34 56 78')).toBe('34612345678');
    expect(canonicalPhone('+34 612345678')).toBe('34612345678');
    expect(canonicalPhone('0034612345678')).toBe('34612345678');
    expect(isValidSpanishPhone('954 123 456')).toBe(true);
    expect(isValidSpanishPhone('612 34 56 7')).toBe(false);
  });

  it('exige nombre y al menos un apellido', () => {
    expect(splitFullName('Pedro Gómez Ruiz')).toEqual({
      firstName: 'Pedro',
      lastName: 'Gómez Ruiz',
    });
    expect(splitFullName('Pedro')).toBeNull();
    expect(splitFullName('Pedro 123')).toBeNull();
  });

  it('reconoce al mismo paciente aunque falten tildes o el segundo apellido', () => {
    const patient = { firstName: 'Pedro', lastName: 'Gómez Ruiz' };
    expect(
      sameName(patient, { firstName: 'pedro', lastName: 'gomez ruiz' }),
    ).toBe(true);
    expect(sameName(patient, { firstName: 'Pedro', lastName: 'Gómez' })).toBe(
      true,
    );
    expect(sameName(patient, { firstName: 'Lucía', lastName: 'Gómez' })).toBe(
      false,
    );
  });

  it('relaciona primera visita y revisión con los tipos de cita de la clínica', () => {
    const types = [
      { id: 'a', name: 'Primera consulta' },
      { id: 'b', name: 'Revisión' },
    ];
    expect(matchVisitType(types, 'primera_visita')?.id).toBe('a');
    expect(matchVisitType(types, 'revision')?.id).toBe('b');
    expect(matchVisitType([], 'revision')).toBeUndefined();
  });

  it('escribe la nota de la cita con el formato acordado', () => {
    expect(
      appointmentNote({
        kind: 'primera_visita',
        reason: ' Dolor de oído ',
        insurance: 'Adeslas',
        contactPhone: '+34600000000',
      }),
    ).toBe(
      'Primera visita · Motivo: Dolor de oído\nAseguradora: Adeslas | Tel. contacto: +34600000000\nPedida por WhatsApp (Verania)',
    );
    expect(
      appointmentNote({
        kind: 'revision',
        reason: 'Control',
        insurance: 'Privado',
        contactPhone: '+34600000000',
        sharedPhone: true,
      }),
    ).toContain('Revisar: este número ya tenía otro paciente');
  });

  it('da la hora y el día en la zona de la clínica', () => {
    const winter = new Date('2027-01-21T16:30:00Z');
    expect(madridIso(winter)).toBe('2027-01-21T17:30:00+01:00');
    expect(dayLabel(winter)).toBe('jueves 21 de enero');
    expect(madridIso(new Date('2027-07-01T08:00:00Z'))).toBe(
      '2027-07-01T10:00:00+02:00',
    );
  });

  it('lee una hora sin zona horaria como hora de Madrid', () => {
    expect(parseSlotStart('2026-12-21T17:00:00').toISOString()).toBe(
      '2026-12-21T16:00:00.000Z',
    );
    expect(parseSlotStart('2027-07-05T17:00').toISOString()).toBe(
      '2027-07-05T15:00:00.000Z',
    );
    expect(parseSlotStart('2026-12-21T17:00:00+01:00').toISOString()).toBe(
      '2026-12-21T16:00:00.000Z',
    );
    expect(Number.isNaN(parseSlotStart('lunes 17:00').getTime())).toBe(true);
  });

  describe('pickSlots', () => {
    // Free every 15 min, 09:00–13:45 and 16:00–19:45 Madrid, 3 days.
    const slots: {
      practitionerId: string;
      practitioner: string;
      at: Date;
    }[] = [];
    for (const day of ['2027-01-21', '2027-01-22', '2027-01-25'])
      for (const [from, to] of [
        [9, 14],
        [16, 20],
      ])
        for (let m = from * 60; m < to * 60; m += 15)
          slots.push({
            practitionerId: 'p1',
            practitioner: 'Dra. Carmen Prieto',
            at: new Date(
              `${day}T${String(Math.floor(m / 60) - 1).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00Z`,
            ),
          });

    it('filtra por turno y fechas, en horas en punto o y media, repartidas', () => {
      const offered = pickSlots(slots, {
        from: '2027-01-21',
        days: 2,
        shift: 'tarde',
      });
      expect(offered).toHaveLength(8);
      expect(new Set(offered.map((slot) => slot.dia))).toEqual(
        new Set(['jueves 21 de enero', 'viernes 22 de enero']),
      );
      for (const slot of offered) {
        expect(Number(slot.hora.slice(0, 2))).toBeGreaterThanOrEqual(14);
        expect(['00', '30']).toContain(slot.hora.slice(3));
      }
      expect(offered[0]).toMatchObject({
        hora: '16:00',
        inicio: '2027-01-21T16:00:00+01:00',
        profesional: 'Dra. Carmen Prieto',
      });
    });

    it('no ofrece más de 12 huecos', () => {
      expect(
        pickSlots(slots, { from: '2027-01-21', days: 7, shift: 'cualquiera' }),
      ).toHaveLength(12);
    });

    it('con una hora pedida devuelve los 3 huecos más cercanos', () => {
      const near = pickSlots(slots, {
        from: '2027-01-21',
        days: 1,
        shift: 'cualquiera',
        near: '17:10',
      });
      expect(near.map((slot) => slot.hora)).toEqual([
        '17:00',
        '17:15',
        '17:30',
      ]);
    });
  });
});
