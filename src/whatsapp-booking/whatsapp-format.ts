export const normalizeText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('es')
    .replace(/\s+/g, ' ')
    .trim();

/** «miércoles, 10 de diciembre de 2026, 10:30» in the clinic's time zone. */
export const formatSlot = (iso: string) =>
  new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));

const GREETING =
  /^(hola|hey|ey|buenas|buenos dias|buenas tardes|buenas noches|buen dia|menu)( (buenas|buenos dias|buenas tardes|buenas noches|buen dia|que tal|a todos|a todas))?[!.¡ ]*$/;

/** A plain greeting (not a request), which opens the welcome menu. */
export const isGreeting = (value: string) =>
  GREETING.test(
    normalizeText(value)
      .replace(/[¡!.,]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );

const SHORT_BOOKING =
  /^(cita|nueva cita|reservar|reservar( una)? cita|quiero (una )?cita|pedir( una)? cita|cita rapida|reserva rapida)$/;
const FULL_BOOKING =
  /^(cita completa|reserva completa|cita detallada|reserva detallada|cita con detalle|reserva con detalle|reservar con detalle)$/;

/**
 * Which booking path a message asks for: «short» (profesional, día y hora) or
 * «full» (also motivo, recordatorio and more information).
 */
export const bookingFlowKind = (
  value: string,
): 'short' | 'full' | undefined => {
  const normalized = normalizeText(value);
  if (FULL_BOOKING.test(normalized)) return 'full';
  return SHORT_BOOKING.test(normalized) ? 'short' : undefined;
};
