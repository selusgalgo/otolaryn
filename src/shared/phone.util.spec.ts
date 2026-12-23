import { formatPhone } from './phone.util';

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
