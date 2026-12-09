import { bookingFlowKind, formatSlot, isGreeting } from './whatsapp-format';

describe('isGreeting', () => {
  it.each([
    'hola',
    'Hola',
    'HOLA!',
    '¡Hola!',
    'buenas',
    'Buenos días',
    'buenas tardes',
    'Hola, buenas tardes',
    'hola buenas',
    'hey',
    'menu',
    'Buenas noches!',
  ])('«%s» es un saludo', (text) => {
    expect(isGreeting(text)).toBe(true);
  });

  it.each([
    'hola quiero una cita',
    'buenas, necesito cita para mañana',
    'cita',
    'cancelar cita',
    'ayuda',
    '1',
  ])('«%s» no es solo un saludo', (text) => {
    expect(isGreeting(text)).toBe(false);
  });
});

describe('formatSlot', () => {
  it('usa la hora de Madrid', () => {
    expect(formatSlot('2026-12-10T09:30:00Z')).toBe(
      'jueves, 10 de diciembre de 2026, 10:30',
    );
    expect(formatSlot('2026-07-10T09:30:00Z')).toBe(
      'viernes, 10 de julio de 2026, 11:30',
    );
  });
});

describe('bookingFlowKind', () => {
  it.each([
    'CITA',
    ' cita ',
    'Reservar cita',
    'quiero una cita',
    'pedir cita',
    'reserva rápida',
    'Nueva cita',
  ])('«%s» pide la reserva corta', (text) => {
    expect(bookingFlowKind(text)).toBe('short');
  });

  it.each([
    'CITA COMPLETA',
    'cita completa',
    'Reserva con detalle',
    'reserva detallada',
    'Cita con detalle',
  ])('«%s» pide la reserva completa', (text) => {
    expect(bookingFlowKind(text)).toBe('full');
  });

  it.each(['hola', 'cancelar cita', 'cambiar cita', 'cita mañana', '1'])(
    '«%s» no abre ninguna reserva',
    (text) => {
      expect(bookingFlowKind(text)).toBeUndefined();
    },
  );
});
