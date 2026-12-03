import { Appointment } from './entities/appointment.entity';
import { AppointmentsService } from './appointments.service';
import type { UpdateAppointmentDto } from './dto/update-appointment.dto';

const ADMIN = { userId: 'u1', role: 'admin' } as never;
const NINE = new Date('2027-06-01T09:00:00.000Z');

function setup(status: Appointment['status']) {
  const appointment = {
    id: 'a1',
    status,
    scheduledAt: new Date(NINE),
    durationMinutes: 30,
    practitionerId: 'p1',
    notes: null,
  } as Appointment;
  const repo = {
    findOne: jest.fn().mockResolvedValue(appointment),
    save: jest.fn((a: Appointment) => Promise.resolve(a)),
  };
  const clinicHours = {
    find: jest.fn().mockResolvedValue(
      // Abierto todos los días de 00:00 a 23:59, sin depender de la zona horaria.
      [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        startTime: '00:00',
        endTime: '23:59',
      })),
    ),
  };
  const service = new AppointmentsService(
    { tenantId: 't1', manager: { getRepository: () => repo } } as never,
    {} as never,
    clinicHours as never,
    {} as never,
    {} as never,
  );
  return { service, appointment };
}

const update = (
  status: Appointment['status'],
  dto: Partial<UpdateAppointmentDto>,
) => {
  const { service } = setup(status);
  return service.update('a1', dto as UpdateAppointmentDto, ADMIN);
};

describe('AppointmentsService.update: cita confirmada', () => {
  it('vuelve a scheduled si se mueve a otra hora', async () => {
    const result = await update('confirmed', {
      scheduledAt: '2027-06-01T10:00:00.000Z',
    });
    expect(result.status).toBe('scheduled');
  });

  it('vuelve a scheduled aunque el formulario reenvíe confirmed', async () => {
    const result = await update('confirmed', {
      scheduledAt: '2027-06-01T10:00:00.000Z',
      status: 'confirmed',
    });
    expect(result.status).toBe('scheduled');
  });

  it('un status explícito distinto del actual manda sobre el movimiento', async () => {
    const result = await update('confirmed', {
      scheduledAt: '2027-06-01T10:00:00.000Z',
      status: 'completed',
    });
    expect(result.status).toBe('completed');
  });

  it('se confirma una cita scheduled, también al moverla a la vez', async () => {
    const result = await update('scheduled', {
      scheduledAt: '2027-06-01T10:00:00.000Z',
      status: 'confirmed',
    });
    expect(result.status).toBe('confirmed');
  });

  it.each([
    ['solo notas', { notes: 'Trae informe' }],
    ['solo duración', { durationMinutes: 45 }],
    ['la misma hora reenviada', { scheduledAt: NINE.toISOString() }],
    ['cambio de profesional', { practitionerId: 'p1' }],
  ])('conserva confirmed con %s', async (_name, dto) => {
    const result = await update('confirmed', dto as never);
    expect(result.status).toBe('confirmed');
  });
});
