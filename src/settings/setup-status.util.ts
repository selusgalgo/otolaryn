// Puesta en marcha por hitos: qué falta para dar citas, para pasar consulta y
// (si la plataforma lo habilita) para reservar por WhatsApp. Todo sale de los
// datos de la clínica, salvo la revisión de antecedentes y aseguradoras, que
// se marca a mano. Funciones puras: el servicio reúne los datos.

export type SetupStatus = 'pending' | 'in_progress' | 'done' | 'attention';

export interface SetupItem {
  key: string;
  label: string;
  done: boolean;
  // Lo recomendado no impide completar el hito.
  required: boolean;
  // La sección exacta de Configuración donde se resuelve.
  href: string;
  hint?: string;
  // Se marca a mano (revisión de antecedentes o aseguradoras).
  manual?: boolean;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface SetupMilestone {
  key: 'agenda' | 'consultation' | 'whatsapp';
  title: string;
  optional: boolean;
  status: SetupStatus;
  items: SetupItem[];
}

export interface SetupFacts {
  clinicHours: number;
  // Si alguien de la clínica ha guardado el horario: una nueva trae uno de
  // serie, que no cuenta hasta que se revisa.
  hoursReviewed: boolean;
  practitioners: number;
  appointmentTypes: number;
  holidayRegion: string | null;
  clinic: {
    name: string | null;
    address: string | null;
    phone: string | null;
    taxId: string | null;
    email: string | null;
    website: string | null;
    healthRegistryNumber: string | null;
  };
  antecedentsReview: { at: Date; by: string | null } | null;
  insurersReview: { at: Date; by: string | null } | null;
  // Cláusulas informativas de protección de datos vigentes (Configuración →
  // Consentimientos). Las escribe la clínica.
  privacyNotices: number;
  // Cuándo se completó por primera vez (null: nunca).
  agendaReadyAt: Date | null;
  consultationReadyAt: Date | null;
  // Solo si la plataforma le ha habilitado WhatsApp.
  whatsapp: {
    connected: boolean;
    problem: boolean;
    clinicEnabled: boolean;
    practitioners: number;
    whatsappTypes: number;
  } | null;
}

// Completado si está todo lo obligatorio. Si algo ya estuvo listo y ha dejado
// de estarlo, o hay un problema, requiere atención. Si no, pendiente (nada
// hecho) o en curso.
export function milestoneStatus(
  items: SetupItem[],
  wasReady: boolean,
  problem = false,
): SetupStatus {
  if (problem) return 'attention';
  const required = items.filter((item) => item.required);
  const done = required.filter((item) => item.done).length;
  if (done === required.length) return 'done';
  if (wasReady) return 'attention';
  return done === 0 ? 'pending' : 'in_progress';
}

const filled = (value: string | null) => !!value?.trim();

function review(
  key: string,
  label: string,
  href: string,
  state: { at: Date; by: string | null } | null,
): SetupItem {
  return {
    key,
    label,
    done: !!state,
    required: true,
    href,
    manual: true,
    ...(state && {
      reviewedAt: state.at.toISOString(),
      ...(state.by && { reviewedBy: state.by }),
    }),
  };
}

export function buildSetupMilestones(facts: SetupFacts): SetupMilestone[] {
  const open = facts.clinicHours > 0;
  const agendaItems: SetupItem[] = [
    {
      key: 'clinic-hours',
      label: 'Horario de la clínica',
      done: open && facts.hoursReviewed,
      required: true,
      href: '/settings/schedule#clinic-hours',
      ...(open &&
        !facts.hoursReviewed && {
          hint: 'Trae uno de serie (de lunes a viernes, mañana y tarde): revísalo y guárdalo.',
        }),
    },
    {
      key: 'practitioner',
      label: 'Al menos un profesional con horario',
      done: open && facts.practitioners > 0,
      required: true,
      // Sin nadie que pase consulta, esa sección está vacía: a Usuarios.
      href:
        facts.practitioners === 0
          ? '/users'
          : '/settings/schedule#practitioner-schedules',
      ...(facts.practitioners === 0 && {
        hint: 'Da de alta en Usuarios a quien pasa consulta o, si eres tú, márcalo en tu propio usuario.',
      }),
    },
    {
      key: 'appointment-type',
      label: 'Al menos un tipo de cita',
      done: facts.appointmentTypes > 0,
      required: true,
      href: '/settings/appointments#appointment-types',
    },
    {
      key: 'holidays',
      label: 'Festivos de tu comunidad',
      done: !!facts.holidayRegion,
      required: false,
      href: '/settings/schedule#holidays',
      hint: 'Recomendado. Los nacionales ya están cargados.',
    },
  ];

  const { clinic } = facts;
  const missing = [
    !filled(clinic.name) && 'nombre',
    !filled(clinic.address) && 'dirección',
    !filled(clinic.phone) && 'teléfono',
  ].filter(Boolean);
  const consultationItems: SetupItem[] = [
    {
      key: 'pdf',
      label: 'Nombre, dirección y teléfono para los PDF',
      done: missing.length === 0,
      required: true,
      href: '/settings/clinic-profile',
      ...(missing.length > 0 && { hint: `Falta: ${missing.join(', ')}.` }),
    },
    {
      key: 'pdf-extra',
      label: 'CIF, email, web y n.º de registro sanitario',
      done: [
        clinic.taxId,
        clinic.email,
        clinic.website,
        clinic.healthRegistryNumber,
      ].every(filled),
      required: false,
      href: '/settings/clinic-profile',
      hint: 'Recomendado. Salen en los PDF si están.',
    },
    {
      key: 'privacy-notice',
      label: 'Cláusula informativa de protección de datos',
      done: facts.privacyNotices > 0,
      required: true,
      href: '/settings/consents',
      ...(facts.privacyNotices === 0 && {
        hint: 'Escribe o pega el texto de tu clínica para que lo firmen los pacientes.',
      }),
    },
    review(
      'antecedentes',
      'Antecedentes revisados',
      '/settings/antecedentes',
      facts.antecedentsReview,
    ),
    review(
      'insurers',
      'Aseguradoras revisadas',
      '/settings/insurance',
      facts.insurersReview,
    ),
  ];

  const milestones: SetupMilestone[] = [
    {
      key: 'agenda',
      title: 'Lista para dar citas',
      optional: false,
      status: milestoneStatus(agendaItems, !!facts.agendaReadyAt),
      items: agendaItems,
    },
    {
      key: 'consultation',
      title: 'Lista para pasar consulta',
      optional: false,
      status: milestoneStatus(consultationItems, !!facts.consultationReadyAt),
      items: consultationItems,
    },
  ];

  const whatsapp = facts.whatsapp;
  if (whatsapp) {
    const items: SetupItem[] = [
      {
        key: 'whatsapp-connection',
        label: 'Cuenta de WhatsApp conectada y activa',
        done: whatsapp.connected,
        required: true,
        href: '/settings/whatsapp-booking',
      },
      {
        key: 'whatsapp-rules',
        label: 'Profesionales y tipos de cita para WhatsApp',
        done: whatsapp.practitioners > 0 && whatsapp.whatsappTypes > 0,
        required: true,
        href: '/settings/whatsapp-booking',
      },
      {
        key: 'whatsapp-open',
        label: 'Reservas abiertas',
        done: whatsapp.clinicEnabled,
        required: true,
        href: '/settings/whatsapp-booking',
      },
    ];
    milestones.push({
      key: 'whatsapp',
      title: 'Reservas por WhatsApp activas',
      optional: true,
      status: milestoneStatus(
        items,
        false,
        whatsapp.problem || (whatsapp.clinicEnabled && !whatsapp.connected),
      ),
      items,
    });
  }
  return milestones;
}

// En Inicio, solo hasta completar los dos primeros; después, solo si algo
// requiere atención.
export function showSetupOnDashboard(
  milestones: SetupMilestone[],
  bothReadyOnce: boolean,
): boolean {
  return (
    !bothReadyOnce ||
    milestones.some((milestone) => milestone.status === 'attention')
  );
}
