import { ClinicHour } from '../iam/entities/clinic-hour.entity';
import { ScheduleAbsence } from '../iam/entities/schedule-absence.entity';
import { Appointment } from './entities/appointment.entity';
import { AppointmentsService } from './appointments.service';
import type { UpdateAppointmentDto } from './dto/update-appointment.dto';

const ADMIN = { userId: 'u1', role: 'admin' } as never;
const NINE = new Date('2027-06-01T09:00:00.000Z');

function setup(
  status: Appointment['status'],
  absences: Partial<ScheduleAbsence>[] = [],
) {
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
  // Abierto todos los días de 00:00 a 23:59, sin depender de la zona horaria, y
  // sin horarios propios ni ausencias salvo los que pida la prueba.
  const find = jest.fn((entity: unknown) =>
    Promise.resolve(
      entity === ClinicHour
        ? [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
            weekday,
            startTime: '00:00',
            endTime: '23:59',
          }))
        : entity === ScheduleAbsence
          ? absences
          : [],
    ),
  );
  const service = new AppointmentsService(
    {
      tenantId: 't1',
      manager: { getRepository: () => repo, find },
    } as never,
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

describe('AppointmentsService.update: cita que se quedó fuera del horario', () => {
  const ABSENT: Partial<ScheduleAbsence> = {
    userId: 'p1',
    startsOn: '2027-06-01',
    endsOn: '2027-06-01',
    startTime: null,
    endTime: null,
  };
  const updateDuringAbsence = (
    status: Appointment['status'],
    dto: Partial<UpdateAppointmentDto>,
  ) =>
    setup(status, [ABSENT]).service.update(
      'a1',
      dto as UpdateAppointmentDto,
      ADMIN,
    );

  it('se puede completar y anotar, aunque el formulario reenvíe su misma hora', async () => {
    const result = await updateDuringAbsence('scheduled', {
      scheduledAt: NINE.toISOString(),
      durationMinutes: 30,
      practitionerId: 'p1',
      status: 'completed',
      notes: 'Vino igualmente',
    });
    expect(result.status).toBe('completed');
  });

  it.each([
    [
      'moverla a otra hora de la ausencia',
      { scheduledAt: '2027-06-01T10:00Z' },
    ],
    ['alargarla', { durationMinutes: 60 }],
  ])('no deja %s', async (_name, dto) => {
    await expect(updateDuringAbsence('scheduled', dto)).rejects.toThrow(
      'está ausente',
    );
  });

  it('no deja recuperar una cancelada', async () => {
    await expect(
      updateDuringAbsence('cancelled', { status: 'scheduled' }),
    ).rejects.toThrow('está ausente');
  });

  it('deja moverla a un día en que sí atiende', async () => {
    const result = await updateDuringAbsence('scheduled', {
      scheduledAt: '2027-06-02T09:00:00.000Z',
    });
    expect(result.scheduledAt.toISOString()).toBe('2027-06-02T09:00:00.000Z');
  });
});
