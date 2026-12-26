import { compactDocumentId, documentIdLetterError } from './document-id.util';

describe('documentIdLetterError', () => {
  it.each(['12345678Z', 'X1234567L', 'Y1234567X', 'Z1234567R'])(
    'acepta el DNI/NIE %s con su letra',
    (id) => expect(documentIdLetterError(id)).toBeNull(),
  );

  it('acepta un DNI escrito con puntos, guion, espacios o en minúscula', () => {
    expect(documentIdLetterError('12.345.678-z')).toBeNull();
    expect(documentIdLetterError(' 12345678 z ')).toBeNull();
  });

  it('acepta un DNI antiguo sin el cero de delante', () => {
    // 01234567L → 1234567 % 23 = 19 → L
    expect(documentIdLetterError('1234567L')).toBeNull();
    expect(documentIdLetterError('1234567A')).toMatch(/DNI/);
  });

  it('rechaza un DNI o un NIE con la letra mal', () => {
    expect(documentIdLetterError('12345678A')).toBe(
      'La letra del documento no corresponde a ese DNI. Revisa el número y la letra.',
    );
    expect(documentIdLetterError('X1234567A')).toMatch(/ese NIE/);
  });

  it.each([
    'AB123456',
    'PAS-998877',
    '123456789',
    '12345678',
    'D-12AB',
    '',
    null,
  ])('no bloquea pasaportes ni otros documentos: %s', (id) =>
    expect(documentIdLetterError(id)).toBeNull(),
  );
});

describe('compactDocumentId', () => {
  it('quita espacios, puntos y guiones y pasa a mayúsculas', () => {
    expect(compactDocumentId(' 12.345.678-z ')).toBe('12345678Z');
    expect(compactDocumentId(null)).toBe('');
  });
});
