import {
  buildSetupMilestones,
  milestoneStatus,
  type SetupFacts,
  type SetupItem,
  showSetupOnDashboard,
} from './setup-status.util';

const item = (done: boolean, required = true): SetupItem => ({
  key: 'x',
  label: 'x',
  done,
  required,
  href: '/settings',
});

const facts = (over: Partial<SetupFacts> = {}): SetupFacts => ({
  clinicHours: 10,
  hoursReviewed: true,
  practitioners: 1,
  appointmentTypes: 1,
  holidayRegion: null,
  clinic: {
    name: 'Clínica',
    address: 'Calle Mayor 1',
    phone: '910 000 000',
    taxId: null,
    email: null,
    website: null,
    healthRegistryNumber: null,
  },
  antecedentsReview: { at: new Date('2026-12-01T10:00:00Z'), by: 'Ana' },
  insurersReview: { at: new Date('2026-12-01T10:00:00Z'), by: null },
  privacyNotices: 1,
  agendaReadyAt: null,
  consultationReadyAt: null,
  whatsapp: null,
  ...over,
});

describe('estado de un hito', () => {
  it('pendiente sin nada, en curso a medias y completado con todo lo obligatorio', () => {
    expect(milestoneStatus([item(false), item(false)], false)).toBe('pending');
    expect(milestoneStatus([item(true), item(false)], false)).toBe(
      'in_progress',
    );
    // Lo recomendado no impide completarlo.
    expect(milestoneStatus([item(true), item(false, false)], false)).toBe(
      'done',
    );
  });

  it('requiere atención si ya estuvo listo y ha dejado de estarlo, o hay un problema', () => {
    expect(milestoneStatus([item(true), item(false)], true)).toBe('attention');
    expect(milestoneStatus([item(true)], false, true)).toBe('attention');
  });
});

describe('hitos de la clínica', () => {
  it('el horario de serie de una clínica nueva no cuenta hasta que se revisa', () => {
    const [agenda] = buildSetupMilestones(facts({ hoursReviewed: false }));
    expect(agenda.status).toBe('in_progress');
    const hours = agenda.items.find((i) => i.key === 'clinic-hours');
    expect(hours?.done).toBe(false);
    expect(hours?.hint).toMatch(/de serie/);
  });

  it('una clínica que ya funciona no empieza de cero: cuenta lo que ya tiene', () => {
    const [agenda, consultation, whatsapp] = buildSetupMilestones(facts());
    expect(agenda.status).toBe('done');
    // Los festivos se recomiendan, sin bloquear.
    expect(agenda.items.find((i) => i.key === 'holidays')).toMatchObject({
      done: false,
      required: false,
    });
    expect(consultation.status).toBe('done');
    expect(whatsapp).toBeUndefined();
  });

  it('sin nadie que pase consulta lleva a Usuarios y dice que puedes ser tú', () => {
    const [agenda] = buildSetupMilestones(facts({ practitioners: 0 }));
    const item = agenda.items.find((i) => i.key === 'practitioner');
    expect(item).toMatchObject({ done: false, href: '/users' });
    expect(item?.hint).toContain('si eres tú');
  });

  it('sin horario de la clínica no hay profesional con horario, y dice qué falta de los PDF', () => {
    const [agenda, consultation] = buildSetupMilestones(
      facts({
        clinicHours: 0,
        clinic: { ...facts().clinic, address: null, phone: '' },
        insurersReview: null,
      }),
    );
    expect(agenda.status).toBe('in_progress');
    expect(agenda.items.find((i) => i.key === 'practitioner')?.done).toBe(
      false,
    );
    const pdf = consultation.items.find((i) => i.key === 'pdf');
    expect(pdf).toMatchObject({
      done: false,
      hint: 'Falta: dirección, teléfono.',
      href: '/settings#clinic-profile',
    });
    expect(consultation.items.find((i) => i.key === 'insurers')).toMatchObject({
      done: false,
      manual: true,
    });
  });

  it('sin cláusula informativa no está lista para pasar consulta', () => {
    const [, pending] = buildSetupMilestones(facts({ privacyNotices: 0 }));
    expect(pending.status).toBe('in_progress');
    expect(pending.items.find((i) => i.key === 'privacy-notice')).toMatchObject(
      { done: false, required: true, href: '/settings#consents' },
    );
    // Si ya estuvo lista (una clínica que ya funcionaba), requiere atención.
    const [, wasReady] = buildSetupMilestones(
      facts({ privacyNotices: 0, consultationReadyAt: new Date() }),
    );
    expect(wasReady.status).toBe('attention');
  });

  it('WhatsApp es opcional y requiere atención si las reservas están abiertas sin conexión', () => {
    const milestones = buildSetupMilestones(
      facts({
        whatsapp: {
          connected: false,
          problem: false,
          clinicEnabled: true,
          practitioners: 1,
          whatsappTypes: 1,
        },
      }),
    );
    const whatsapp = milestones[2];
    expect(whatsapp).toMatchObject({ optional: true, status: 'attention' });
  });

  it('en Inicio hasta completar los dos primeros, y después solo si algo requiere atención', () => {
    const done = buildSetupMilestones(facts());
    expect(showSetupOnDashboard(done, false)).toBe(true);
    expect(showSetupOnDashboard(done, true)).toBe(false);
    const broken = buildSetupMilestones(
      facts({ appointmentTypes: 0, agendaReadyAt: new Date() }),
    );
    expect(broken[0].status).toBe('attention');
    expect(showSetupOnDashboard(broken, true)).toBe(true);
  });
});
