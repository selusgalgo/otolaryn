import { normalizeText } from './whatsapp-format';

/**
 * Pure helpers for the «Verania» AI assistant endpoints. They hold the rules
 * that must not depend on the language model: confirmation, identity matching,
 * the appointment note and which slots are offered.
 */

/** The patient's own latest message must be a clear «yes» to the summary. */
const CONFIRMATION =
  /^\s*(s[ií]|vale|ok|okay|confirm[oa]|correcto|perfecto|de acuerdo|adelante|claro|genial|est[aá] bien|todo bien|venga)(?![a-záéíóúñ])/i;

export const isConfirmation = (message: string) =>
  CONFIRMATION.test(message ?? '');

/** «34600000000» for any Spanish or international spelling of a phone. */
export function canonicalPhone(value: string): string {
  let digits = (value ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^[6789]\d{8}$/.test(digits)) digits = `34${digits}`;
  return digits;
}

/** A Spanish mobile or landline, with or without +34. */
export const isValidSpanishPhone = (value: string) =>
  /^34[6789]\d{8}$/.test(canonicalPhone(value));

export const e164 = (value: string) => `+${canonicalPhone(value)}`;

/** «Pedro Gómez Ruiz» → first name «Pedro», last name «Gómez Ruiz». */
export function splitFullName(
  full: string,
): { firstName: string; lastName: string } | null {
  const words = (full ?? '').trim().replace(/\s+/g, ' ').split(' ');
  if (words.length < 2 || words.some((word) => !/\p{L}/u.test(word)))
    return null;
  return { firstName: words[0], lastName: words.slice(1).join(' ') };
}

/**
 * Same person if the full name matches, ignoring accents and case, or if the
 * first name and first surname match (a patient often omits the second one).
 */
export function sameName(
  patient: { firstName: string; lastName: string },
  given: { firstName: string; lastName: string },
): boolean {
  const a = normalizeText(`${patient.firstName} ${patient.lastName}`);
  const b = normalizeText(`${given.firstName} ${given.lastName}`);
  if (a === b) return true;
  const [aFirst, aSurname] = a.split(' ');
  const [bFirst, bSurname] = b.split(' ');
  return Boolean(aSurname && aFirst === bFirst && aSurname === bSurname);
}

export type VisitKind = 'primera_visita' | 'revision';

export const visitKindLabel = (kind: VisitKind) =>
  kind === 'primera_visita' ? 'Primera visita' : 'Revisión';

/** Finds the clinic's configured WhatsApp visit type that matches the kind. */
export function matchVisitType<T extends { id: string; name: string }>(
  types: T[],
  kind: VisitKind,
): T | undefined {
  const pattern = kind === 'primera_visita' ? /primera|nuev/ : /revis|segui/;
  return types.find((type) => pattern.test(normalizeText(type.name)));
}

/** The note stored on the appointment, in the format reception reads. */
export function appointmentNote(input: {
  kind: VisitKind;
  reason: string;
  insurance: string;
  contactPhone: string;
  sharedPhone?: boolean;
}): string {
  const lines = [
    `${visitKindLabel(input.kind)} · Motivo: ${input.reason.trim()}`,
    `Aseguradora: ${input.insurance} | Tel. contacto: ${input.contactPhone}`,
    'Pedida por WhatsApp (Verania)',
  ];
  if (input.sharedPhone)
    lines.push(
      'Revisar: este número ya tenía otro paciente; comprobar que no es un duplicado.',
    );
  return lines.join('\n');
}

const madridParts = (instant: Date) => {
  const parts = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(instant);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')) % 24,
    minute: Number(get('minute')),
    time: `${get('hour').padStart(2, '0').replace('24', '00')}:${get('minute')}`,
  };
};

/** «jueves 21 de enero» in the clinic's time zone. */
export const dayLabel = (instant: Date) =>
  new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    .format(instant)
    .replace(',', '');

/** ISO with the Madrid offset, e.g. 2027-01-21T17:30:00+01:00. */
export function madridIso(instant: Date): string {
  const { date, time } = madridParts(instant);
  const asUtc = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
    Number(time.slice(0, 2)),
    Number(time.slice(3, 5)),
  );
  const offset = Math.round((asUtc - instant.getTime()) / 60000);
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return `${date}T${time}:00${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

export type Shift = 'manana' | 'tarde' | 'cualquiera';

export type OfferedSlot = {
  profesionalId: string;
  profesional: string;
  inicio: string;
  dia: string;
  hora: string;
};

/**
 * Chooses which free slots to offer: within the dates and shift asked for,
 * on the hour or half hour, at most `perDay` spread over each day and
 * professional, and at most `limit` overall. With `near` (HH:MM) it returns
 * the slots closest to that time instead.
 */
export function pickSlots(
  slots: { practitionerId: string; practitioner: string; at: Date }[],
  options: {
    from: string;
    days: number;
    shift: Shift;
    near?: string;
    perDay?: number;
    limit?: number;
  },
): OfferedSlot[] {
  const perDay = options.perDay ?? 4;
  const limit = options.limit ?? 12;
  const end = new Date(`${options.from}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + options.days);
  const last = end.toISOString().slice(0, 10);
  const eligible = slots
    .map((slot) => ({ ...slot, local: madridParts(slot.at) }))
    .filter(
      ({ local }) =>
        local.date >= options.from &&
        local.date < last &&
        (options.shift === 'cualquiera' ||
          (options.shift === 'manana' ? local.hour < 14 : local.hour >= 14)),
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const toOffer = (slot: (typeof eligible)[number]): OfferedSlot => ({
    profesionalId: slot.practitionerId,
    profesional: slot.practitioner,
    inicio: madridIso(slot.at),
    dia: dayLabel(slot.at),
    hora: slot.local.time,
  });
  if (options.near && /^\d{2}:\d{2}$/.test(options.near)) {
    const target =
      Number(options.near.slice(0, 2)) * 60 + Number(options.near.slice(3));
    return eligible
      .map((slot) => ({
        slot,
        distance: Math.abs(slot.local.hour * 60 + slot.local.minute - target),
      }))
      .sort((a, b) => a.distance - b.distance || +a.slot.at - +b.slot.at)
      .slice(0, 3)
      .map(({ slot }) => toOffer(slot))
      .sort((a, b) => a.inicio.localeCompare(b.inicio));
  }
  const groups = new Map<string, typeof eligible>();
  for (const slot of eligible) {
    if (slot.local.minute % 30 !== 0) continue;
    const key = `${slot.local.date}|${slot.practitionerId}`;
    groups.set(key, [...(groups.get(key) ?? []), slot]);
  }
  const chosen: typeof eligible = [];
  for (const group of groups.values()) {
    if (group.length <= perDay) {
      chosen.push(...group);
      continue;
    }
    const step = (group.length - 1) / (perDay - 1);
    for (let i = 0; i < perDay; i++) chosen.push(group[Math.round(i * step)]);
  }
  return chosen
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, limit)
    .map(toOffer);
}

/** The Madrid calendar date of an instant, YYYY-MM-DD. */
export const madridDate = (instant: Date) => madridParts(instant).date;

/**
 * Parses a slot start. With Z or an offset it is taken as is; without one it
 * is read as Madrid local time, because that is how the patient and the model
 * speak about it.
 */
export function parseSlotStart(value: string): Date {
  if (/(Z|[+-]\d{2}:\d{2})$/.test(value)) return new Date(value);
  const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?/.exec(value)?.[0];
  if (!local) return new Date(NaN);
  const withSeconds = local.length === 16 ? `${local}:00` : local;
  // The offset Madrid has around that moment (+01:00 or +02:00).
  const offset = madridIso(new Date(`${withSeconds}Z`)).slice(19);
  return new Date(`${withSeconds}${offset}`);
}
