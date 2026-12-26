import { createHash } from 'node:crypto';
import {
  allowsRefusal,
  canCollectConsent,
  canReadConsent,
  consentDocumentHash,
  isSignaturePng,
  MAX_SIGNATURE_PNG_LENGTH,
  typedNameMatches,
} from './consent-rules';

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const pngUrl = (bytes: Buffer) =>
  `data:image/png;base64,${bytes.toString('base64')}`;

const doctor = { role: 'profesional', staffFunction: null };
const adminDoctor = { role: 'admin', staffFunction: 'profesional' };
const manager = { role: 'admin', staffFunction: null };
const reception = { role: 'recepcion', staffFunction: null };

describe('consent-rules', () => {
  it('cualquiera recoge la cláusula, comunicaciones e imagen', () => {
    for (const kind of ['informativa', 'comunicaciones', 'imagen'] as const) {
      for (const user of [doctor, adminDoctor, manager, reception]) {
        expect(canCollectConsent(kind, user)).toBe(true);
      }
    }
  });

  it('un procedimiento solo lo recoge quien pasa consulta', () => {
    expect(canCollectConsent('procedimiento', doctor)).toBe(true);
    expect(canCollectConsent('procedimiento', adminDoctor)).toBe(true);
    expect(canCollectConsent('procedimiento', manager)).toBe(false);
    expect(canCollectConsent('procedimiento', reception)).toBe(false);
  });

  it('recepción no lee el texto de un procedimiento; el resto sí', () => {
    expect(canReadConsent('procedimiento', reception)).toBe(false);
    expect(canReadConsent('procedimiento', manager)).toBe(true);
    expect(canReadConsent('informativa', reception)).toBe(true);
  });

  it('solo las autorizaciones admiten «No acepta»', () => {
    expect(allowsRefusal('comunicaciones')).toBe(true);
    expect(allowsRefusal('imagen')).toBe(true);
    expect(allowsRefusal('informativa')).toBe(false);
    expect(allowsRefusal('procedimiento')).toBe(false);
  });

  it('la huella es el SHA-256 del título y el texto', () => {
    const expected = createHash('sha256')
      .update('Título\n\nTexto con ñ')
      .digest('hex');
    expect(consentDocumentHash('Título', 'Texto con ñ')).toBe(expected);
    expect(consentDocumentHash('Título', 'Texto con n')).not.toBe(expected);
  });

  it('acepta un PNG y rechaza lo que no lo es', () => {
    expect(isSignaturePng(pngUrl(PNG))).toBe(true);
    expect(isSignaturePng(pngUrl(Buffer.from('GIF89a-no-es-png')))).toBe(false);
    expect(
      isSignaturePng(`data:image/jpeg;base64,${PNG.toString('base64')}`),
    ).toBe(false);
    expect(isSignaturePng('data:image/png;base64,***')).toBe(false);
    expect(
      isSignaturePng(
        `data:image/png;base64,${'A'.repeat(MAX_SIGNATURE_PNG_LENGTH)}`,
      ),
    ).toBe(false);
  });

  it('el nombre escrito tiene que ser el de quien firma', () => {
    expect(typedNameMatches('  jose   perez ', 'José Pérez')).toBe(true);
    expect(typedNameMatches('José', 'José Pérez')).toBe(false);
    expect(typedNameMatches('   ', '   ')).toBe(false);
  });
});
