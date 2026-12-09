import { formatSlot, isGreeting } from './whatsapp-format';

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
