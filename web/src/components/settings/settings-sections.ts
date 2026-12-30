import {
  BuildingOffice2Icon,
  CalendarDaysIcon,
  ClipboardDocumentListIcon,
  ChatBubbleLeftRightIcon,
  ClockIcon,
  DocumentCheckIcon,
  LockClosedIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";

// Single list behind both the Configuración side menu (SettingsNav) and
// each section's heading (SettingsSection), so a title or description is
// only ever spelled out once. `id` is the section's URL (/settings/<id>):
// one section at a time, each block in it with its own save.
export const SETTINGS_SECTIONS: {
  id: string;
  title: string;
  description: string;
  icon: typeof ClockIcon;
}[] = [
  {
    id: "setup",
    title: "Puesta en marcha",
    description:
      "Lo que falta para dar citas y pasar consulta. Se hace en cualquier orden y se puede dejar a medias.",
    icon: RocketLaunchIcon,
  },
  {
    id: "clinic-profile",
    title: "Perfil de la clínica",
    description:
      "Nombre, dirección, contacto, CIF, registro sanitario y logotipo que aparecen en los PDF exportados.",
    icon: BuildingOffice2Icon,
  },
  {
    id: "schedule",
    title: "Horarios y ausencias",
    description:
      "Cuándo atiende la clínica y cada profesional. La Agenda y WhatsApp solo ofrecen esas horas.",
    icon: ClockIcon,
  },
  {
    id: "appointments",
    title: "Citas",
    description:
      "Los tipos de cita y las duraciones que puedes elegir al dar una.",
    icon: CalendarDaysIcon,
  },
  {
    id: "whatsapp-booking",
    title: "WhatsApp",
    description: "Disponibilidad y opciones de reserva por WhatsApp.",
    icon: ChatBubbleLeftRightIcon,
  },
  {
    id: "antecedentes",
    title: "Antecedentes",
    description:
      "Etiquetas que los profesionales pueden marcar en la ficha de cada paciente.",
    icon: ClipboardDocumentListIcon,
  },
  {
    id: "insurance",
    title: "Compañías de seguros",
    description: "Aseguradoras con las que trabaja la clínica.",
    icon: ShieldCheckIcon,
  },
  {
    id: "consents",
    title: "Consentimientos",
    description:
      "Los textos que firman los pacientes en la clínica: cláusula informativa, comunicaciones, imagen y consentimientos informados.",
    icon: DocumentCheckIcon,
  },
  {
    id: "security",
    title: "Seguridad",
    description:
      "La verificación en dos pasos y los ordenadores desde los que pueden entrar los profesionales.",
    icon: LockClosedIcon,
  },
];

// La primera sección es la portada de Configuración.
export function settingsHref(id: string): string {
  return id === "setup" ? "/settings" : `/settings/${id}`;
}

// Bloques con ancla dentro de una sección.
const SECTION_OF_ANCHOR: Record<string, string> = {
  "clinic-hours": "schedule",
  "practitioner-schedules": "schedule",
  holidays: "schedule",
  "appointment-types": "appointments",
};

// Configuración fue una sola página con anclas (/settings#consents). A dónde
// lleva hoy un enlace o marcador de entonces; null si no es de aquellos.
export function legacySettingsHref(hash: string): string | null {
  const anchor = hash.replace(/^#/, "");
  const section = SECTION_OF_ANCHOR[anchor];
  if (section) return `${settingsHref(section)}#${anchor}`;
  return SETTINGS_SECTIONS.some(({ id }) => id === anchor)
    ? settingsHref(anchor)
    : null;
}
