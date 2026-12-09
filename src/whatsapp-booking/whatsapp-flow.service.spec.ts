import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { signFlowToken } from './whatsapp-flow-crypto';
import { WhatsappFlowService } from './whatsapp-flow.service';

const KEY = 'ab'.repeat(32);
const TENANT = '11111111-1111-4111-8111-111111111111';
const PRACTITIONER = '22222222-2222-4222-8222-222222222222';
// Always inside the 31-day window the Flow offers.
const DATE = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const SLOT = `${DATE}T09:00:00.000Z`;

function build(settings: {
  askReason: boolean;
  reminderHours: number;
  receptionPhone?: string;
  cancellations?: boolean;
}) {
  const booking = {
    practitioners: jest
      .fn()
      .mockResolvedValue([
        { id: PRACTITIONER, firstName: 'Ana', lastName: 'Ruiz' },
      ]),
    availableDates: jest.fn().mockResolvedValue([DATE]),
    slots: jest.fn().mockResolvedValue([{ scheduledAt: SLOT }]),
    clinicSettings: jest.fn().mockResolvedValue({
      askReason: settings.askReason,
      features: {
        reminderHours: settings.reminderHours,
        receptionPhone: settings.receptionPhone ?? '',
        receptionHours: '',
      },
    }),
    cancellationsEnabled: jest
      .fn()
      .mockResolvedValue(settings.cancellations ?? false),
    book: jest.fn().mockResolvedValue({
      id: 'cita-1',
      status: 'scheduled',
      scheduledAt: new Date(SLOT),
    }),
  };
  const config = new ConfigService({ WHATSAPP_CREDENTIAL_KEY: KEY });
  const service = new WhatsappFlowService(
    {} as never,
    {} as never,
    config,
    booking as never,
    {} as never,
  );
  const internals = service as unknown as {
    inTenant: (tenant: string, op: () => Promise<unknown>) => Promise<unknown>;
    session: () => Promise<unknown>;
    scheduleConfirmation: (...args: unknown[]) => void;
  };
  jest.spyOn(internals, 'inTenant').mockImplementation((_t, op) => op());
  jest.spyOn(internals, 'session').mockResolvedValue({
    tenantId: TENANT,
    phone: '+34699990001',
    phoneNumberId: '777',
  });
  const confirmation = jest
    .spyOn(internals, 'scheduleConfirmation')
    .mockImplementation(() => undefined);
  const flow_token = signFlowToken(KEY, {
    tenantId: TENANT,
    phone: '+34699990001',
    phoneNumberId: '777',
  });
  const screen = (screenName: string, data: Record<string, unknown>) =>
    service.handle({
      action: 'data_exchange',
      screen: screenName,
      flow_token,
      data,
    }) as Promise<{ screen: string; data: Record<string, unknown> }>;
  return { service, booking, confirmation, screen };
}

const common = {
  profesional: PRACTITIONER,
  fecha: DATE,
  hora: SLOT,
  nombre: 'Ana García López',
  nacimiento: '1990-04-21',
};

describe('WhatsappFlowService · camino corto', () => {
  it('va de los datos al resumen sin pantallas extra y reserva sin motivo ni recordatorio', async () => {
    const { booking, confirmation, screen } = build({
      askReason: true,
      reminderHours: 24,
    });
    const summary = await screen('DATOS', common);
    expect(summary.screen).toBe('RESUMEN');
    expect(Object.keys(summary.data)).toEqual(['resumen']);
    const done = await screen('RESUMEN', common);
    expect(done.screen).toBe('SUCCESS');
    const [dto] = booking.book.mock.calls[0] as [Record<string, unknown>];
    expect(dto.reason).toBeUndefined();
    expect(dto.reminderOptIn).toBeUndefined();
    expect(confirmation.mock.calls[0][5]).toBeUndefined();
  });
});

describe('WhatsappFlowService · camino completo', () => {
  const full = { ...common, variante: 'completa' };

  it('pide motivo y recordatorio, los resume y los reserva', async () => {
    const { booking, confirmation, screen } = build({
      askReason: true,
      reminderHours: 24,
      receptionPhone: '600 000 000',
      cancellations: true,
    });
    const extras = await screen('DATOS', full);
    expect(extras.screen).toBe('EXTRAS');
    expect(extras.data).toMatchObject({
      mostrar_motivo: true,
      mostrar_recordatorio: true,
    });
    expect(extras.data.opciones_recordatorio).toEqual([
      { id: 'si', title: 'Sí, avísame 1 día antes' },
      { id: 'no', title: 'No, gracias' },
    ]);

    const extra = {
      ...full,
      motivo: ' Revisión \n  anual ',
      recordatorio: 'si',
    };
    const summary = await screen('EXTRAS', extra);
    expect(summary.screen).toBe('RESUMEN');
    expect(summary.data.resumen).toContain('Motivo: Revisión anual');
    expect(summary.data.resumen).toContain('Recordatorio por WhatsApp: sí');
    expect(summary.data).toMatchObject({
      motivo: 'Revisión anual',
      recordatorio: 'si',
    });
    expect(String(summary.data.info)).toContain('CANCELAR CITA');
    expect(String(summary.data.info)).toContain('Teléfono: 600 000 000.');

    const done = await screen('RESUMEN', {
      ...full,
      motivo: summary.data.motivo,
      recordatorio: summary.data.recordatorio,
    });
    expect(done.screen).toBe('SUCCESS');
    expect((booking.book.mock.calls[0] as unknown[])[0]).toMatchObject({
      reason: 'Revisión anual',
      reminderOptIn: true,
    });
    expect(confirmation.mock.calls[0][5]).toMatchObject({ reminder: true });
  });

  it('no ofrece ni acepta lo que la clínica no tiene activado', async () => {
    const { booking, screen } = build({ askReason: false, reminderHours: 0 });
    const summary = await screen('DATOS', {
      ...full,
      motivo: 'algo',
      recordatorio: 'si',
    });
    expect(summary.screen).toBe('RESUMEN');
    expect(summary.data.resumen).not.toContain('Motivo');
    expect(summary.data.recordatorio).toBe('no');
    await screen('RESUMEN', { ...full, motivo: 'algo', recordatorio: 'si' });
    const [dto] = booking.book.mock.calls[0] as [Record<string, unknown>];
    expect(dto.reason).toBeUndefined();
    expect(dto.reminderOptIn).toBeUndefined();
  });

  it('solo pregunta lo que la clínica tiene activado', async () => {
    const { screen } = build({ askReason: true, reminderHours: 0 });
    const extras = await screen('DATOS', full);
    expect(extras.data).toMatchObject({
      mostrar_motivo: true,
      mostrar_recordatorio: false,
    });
  });

  it('rechaza un motivo demasiado largo y vuelve a la misma pantalla', async () => {
    const { booking, screen } = build({ askReason: true, reminderHours: 24 });
    const back = await screen('EXTRAS', { ...full, motivo: 'x'.repeat(301) });
    expect(back.screen).toBe('EXTRAS');
    expect(back.data.error_message).toBeTruthy();
    expect(booking.book).not.toHaveBeenCalled();
  });

  it('si la reserva falla vuelve al resumen conservando el detalle', async () => {
    const { booking, screen } = build({ askReason: true, reminderHours: 24 });
    booking.book.mockRejectedValueOnce(new HttpException('ocupado', 409));
    const back = await screen('RESUMEN', {
      ...full,
      motivo: 'Revisión',
      recordatorio: 'no',
    });
    expect(back.screen).toBe('RESUMEN');
    expect(back.data.error_message).toBeTruthy();
    expect(back.data).toMatchObject({ motivo: 'Revisión', recordatorio: 'no' });
  });
});
