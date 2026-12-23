import { clinicHeader, type ClinicProfileData } from './clinic-header.util';

const BASE: ClinicProfileData = {
  name: 'Clínica Aurora',
  tagline: null,
  address: 'Calle Mayor 1, Sevilla',
  phone: '954 000 000',
  logo: null,
};

// Todos los textos de la cabecera, en orden.
function lines(clinic: ClinicProfileData): string[] {
  const [header] = clinicHeader(clinic) as [{ stack: { text: string }[] }];
  return header.stack.map((item) => item.text);
}

describe('clinicHeader', () => {
  it('sin los datos nuevos queda como antes: nombre, dirección y teléfono', () => {
    expect(lines(BASE)).toEqual([
      'Clínica Aurora',
      'Calle Mayor 1, Sevilla',
      'Tel.: 954 000 000',
    ]);
  });

  it('añade email, web, CIF y registro sanitario cuando están rellenos', () => {
    expect(
      lines({
        ...BASE,
        email: 'recepcion@aurora.test',
        website: 'www.aurora.test',
        taxId: 'B12345674',
        healthRegistryNumber: 'NICA 12345',
      }),
    ).toEqual([
      'Clínica Aurora',
      'Calle Mayor 1, Sevilla',
      'Tel.: 954 000 000 · recepcion@aurora.test · www.aurora.test',
      'CIF: B12345674 · N.º de registro sanitario: NICA 12345',
    ]);
  });

  it('enseña solo lo que haya: el CIF sin registro y la web sin teléfono', () => {
    expect(
      lines({
        ...BASE,
        phone: null,
        website: 'aurora.test',
        taxId: 'B12345674',
      }),
    ).toEqual([
      'Clínica Aurora',
      'Calle Mayor 1, Sevilla',
      'aurora.test',
      'CIF: B12345674',
    ]);
  });
});
