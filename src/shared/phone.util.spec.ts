import {
  assertCompletePhone,
  formatPhone,
  isIncompletePhone,
} from './phone.util';

// Los mismos casos que web/src/lib/phone.test.ts: los dos lados deben dar
// el mismo formato.
describe('formatPhone', () => {
  it.each([
    ['600123123', '+34 600 123 123'],
    ['600 12 31 23', '+34 600 123 123'],
    ['600-123-123', '+34 600 123 123'],
    ['+34600123123', '+34 600 123 123'],
    ['+34 600.123.123', '+34 600 123 123'],
    ['0034 600 123 123', '+34 600 123 123'],
    ['954 123 456', '+34 954 123 456'],
    ['+44 7700 900123', '+447700900123'],
    ['0044 7700 900123', '+447700900123'],
  ])('%s → %s', (input, expected) => expect(formatPhone(input)).toBe(expected));

  it.each(['645575702/955761278', '600123123 ext. 4', '112', '12345', ''])(
    'deja como está lo que no es un teléfono claro: «%s»',
    (input) => expect(formatPhone(input)).toBe(input),
  );

  it('aplicarlo dos veces no cambia nada', () => {
    for (const phone of ['600123123', '+44 7700 900123', '954-123-456']) {
      expect(formatPhone(formatPhone(phone))).toBe(formatPhone(phone));
    }
  });
});

describe('teléfono a medias', () => {
  it.each(['6123', '91 555 12', '+34 600 12', '0034 600 12', '+376 12'])(
    'lo es «%s»',
    (phone) => expect(isIncompletePhone(phone)).toBe(true),
  );

  it.each([
    '600 123 123',
    '+34 954 123 456',
    '+376 312 345',
    '0044 7700 900123',
    '645575702/955761278',
    '954 123 456 ext. 4',
  ])('no lo es «%s»', (phone) => expect(isIncompletePhone(phone)).toBe(false));

  it('se rechaza al escribirlo, no si la ficha ya lo tenía así', () => {
    expect(() => assertCompletePhone('6123', null)).toThrow(/incompleto/);
    expect(() => assertCompletePhone('6123', '954 123 456')).toThrow();
    expect(() => assertCompletePhone('6123', '6123')).not.toThrow();
    expect(() => assertCompletePhone(null, '6123')).not.toThrow();
  });
});
