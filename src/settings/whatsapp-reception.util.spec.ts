import { clinicHoursText, receptionContact } from './whatsapp-reception.util';

const week = (open: Record<number, [string, string][]>) =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: (open[weekday] ?? []).map(([startTime, endTime]) => ({
      startTime,
      endTime,
    })),
  }));

describe('horario de la clínica para WhatsApp', () => {
  it('junta los días seguidos con las mismas horas y dice cada tramo', () => {
    const split: [string, string][] = [
      ['09:00', '13:00'],
      ['16:00', '20:00'],
    ];
    expect(
      clinicHoursText(
        week({
          0: split,
          1: split,
          2: split,
          3: split,
          4: split,
          5: [['10:00', '13:00']],
        }),
      ),
    ).toBe(
      'De lunes a viernes de 9:00 a 13:00 y de 16:00 a 20:00; sábado de 10:00 a 13:00',
    );
  });

  it('dos días seguidos van con «y», los sueltos solos y los tramos pegados son uno', () => {
    expect(
      clinicHoursText(
        week({
          0: [
            ['09:00', '12:00'],
            ['12:00', '15:00'],
          ],
          1: [['09:00', '15:00']],
          3: [['09:00', '15:00']],
        }),
      ),
    ).toBe('Lunes y martes de 9:00 a 15:00; jueves de 9:00 a 15:00');
  });

  it('si no abre ningún día, no dice nada', () => {
    expect(clinicHoursText(week({}))).toBe('');
  });
});

describe('contacto de recepción en WhatsApp', () => {
  const clinic = {
    phone: '910 000 000',
    hours: 'De lunes a viernes de 9:00 a 14:00',
  };

  it('da el teléfono y el horario de la clínica, aunque quede un horario antiguo escrito', () => {
    expect(
      receptionContact(
        { receptionPhone: '', receptionHours: 'L-V 8 a 15' },
        clinic,
      ),
    ).toEqual(clinic);
  });

  it('solo da otro teléfono u otro horario si se han puesto expresamente', () => {
    expect(
      receptionContact(
        {
          receptionPhone: '600 000 000',
          receptionHours: 'Solo mañanas',
          customReceptionHours: true,
        },
        clinic,
      ),
    ).toEqual({ phone: '600 000 000', hours: 'Solo mañanas' });
  });
});
