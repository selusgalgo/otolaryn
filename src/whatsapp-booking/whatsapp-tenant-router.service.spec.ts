import { opensBookingFlow } from './whatsapp-tenant-router.service';

describe('opensBookingFlow', () => {
  it.each([
    'CITA',
    'cita',
    ' Reservar cita ',
    'reservar una cita',
    'Quiero cita',
    'pedir cita',
    'Nueva cita',
    'reservar',
  ])('abre el Flow con «%s»', (text) => {
    expect(opensBookingFlow(text)).toBe(true);
  });

  it.each(['hola', 'cancelar cita', 'cambiar cita', '1', 'SI', 'cita mañana'])(
    'no abre el Flow con «%s»',
    (text) => {
      expect(opensBookingFlow(text)).toBe(false);
    },
  );
});
