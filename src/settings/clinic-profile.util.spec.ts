import { BadRequestException } from '@nestjs/common';
import { parseClinicProfileFields } from './clinic-profile.util';

describe('parseClinicProfileFields', () => {
  it('normaliza el CIF y el email, y deja vacío lo que no se rellena', () => {
    expect(
      parseClinicProfileFields({
        name: '  Clínica Aurora ',
        taxId: 'b-1234567 4',
        email: ' Recepcion@Aurora.TEST ',
        website: 'www.aurora.test',
        healthRegistryNumber: ' NICA 12345 ',
        tagline: '',
      }),
    ).toEqual({
      name: 'Clínica Aurora',
      tagline: null,
      address: null,
      phone: null,
      taxId: 'B12345674',
      email: 'recepcion@aurora.test',
      website: 'www.aurora.test',
      healthRegistryNumber: 'NICA 12345',
    });
  });

  it('acepta el NIF de un autónomo como CIF', () => {
    expect(
      parseClinicProfileFields({ name: 'Consulta', taxId: '12345678Z' }).taxId,
    ).toBe('12345678Z');
  });

  it.each([
    ['un CIF con el control mal', { taxId: 'B12345675' }, /CIF/],
    ['un email sin dominio', { email: 'recepcion@aurora' }, /email/],
    ['una web sin dominio', { website: 'clinica' }, /web/],
    ['una web que no es http', { website: 'ftp://aurora.test' }, /web/],
    ['un nombre vacío', { name: '  ' }, /nombre/],
  ])('rechaza %s', (_label, fields, message) => {
    expect(() =>
      parseClinicProfileFields({ name: 'Consulta', ...fields }),
    ).toThrow(BadRequestException);
    expect(() =>
      parseClinicProfileFields({ name: 'Consulta', ...fields }),
    ).toThrow(message);
  });

  it('no pone límite a la dirección, que nunca lo tuvo', () => {
    const address = 'Calle '.repeat(100);
    expect(parseClinicProfileFields({ name: 'C', address }).address).toBe(
      address.trim(),
    );
  });
});
