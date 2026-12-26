import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import {
  type ConsultationField,
  type ConsultationTemplate,
  fieldLabel,
  visibleFields,
} from '../clinical-entries/consultation-template';
import type { ClinicalEntry } from '../clinical-entries/entities/clinical-entry.entity';
import type {
  HolderRelationship,
  Patient,
  PatientGender,
} from '../patients/entities/patient.entity';
import { clinicHeader } from './clinic-header.util';
import type { ClinicProfileData } from './clinic-header.util';
import { richTextToPdfContent } from './rich-text-to-pdf.util';

export interface MarkedAntecedente {
  name: string;
  detalle: string | null;
}

export interface PatientRecordPdfData {
  clinic: ClinicProfileData;
  patient: Patient;
  insuranceName: string | null;
  personalAntecedentes: MarkedAntecedente[];
  familiarAntecedentes: MarkedAntecedente[];
  entries: ClinicalEntry[];
  consultationTemplate: ConsultationTemplate;
  // Campos marcados a medida para la clínica (NULL = los de la plantilla).
  consultationFields?: string[] | null;
  // Bloques a imprimir; sin él, todos.
  sections?: Set<PatientRecordSection>;
  // Titular, si el paciente es familiar a cargo (PatientsService.findHolderLinks).
  holder?: {
    firstName: string;
    lastName: string;
    documentId: string | null;
  } | null;
}

export const HOLDER_RELATIONSHIP_LABEL: Record<HolderRelationship, string> = {
  hijo: 'Hijo/a',
  conyuge: 'Cónyuge',
  otro: 'Otro',
};

// dateOfBirth is a pure calendar date (Postgres `date`, no time-of-day or
// timezone attached) — regex-extracted straight from the "YYYY-MM-DD"
// string TypeORM returns for it, same approach as the frontend's own
// formatDateOnly (web/src/lib/utils.ts), rather than routing it through a
// Date object: `new Date("1980-05-10")` is UTC midnight, which renders as
// the day *before* once formatted in a server whose local zone sits west
// of UTC — a real, easy-to-miss off-by-one for a value that was never a
// point in time to begin with.
export function formatCalendarDate(value: string | null): string {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '—';
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

// visitDate/createdAt are `timestamptz` — real points in time, so unlike
// dateOfBirth above they do need an explicit timezone to render as a
// calendar date. Europe/Madrid, same as AppointmentsService's own
// CLINIC_TIME_ZONE: this app is built for one clinic in Spain, and a PDF
// generated on a server running in any other zone (UTC is typical) must
// still show the clinic's own day, not the server's.
const CLINIC_TIME_ZONE = 'Europe/Madrid';

export function formatClinicDate(value: Date): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: CLINIC_TIME_ZONE,
  }).format(value);
}

function sectionTitle(text: string): Content {
  return { text, fontSize: 13, bold: true, margin: [0, 14, 0, 6] };
}

// entries is sorted newest-first (see
// ClinicalEntriesService.findAllForPatientUnpaged), so the earliest visit —
// "fecha de primera consulta" — is simply its last element. There's no
// separate stored column for this (patients.first_consultation_date was
// added then dropped early in the project, see
// DropPatientFirstConsultationDate1734600000000): the patient's own
// consultas are already the source of truth for when they were first seen.
function firstConsultationDate(entries: ClinicalEntry[]): string {
  if (entries.length === 0) return '—';
  return formatClinicDate(entries[entries.length - 1].visitDate);
}

export const GENDER_LABEL: Record<PatientGender, string> = {
  hombre: 'Hombre',
  mujer: 'Mujer',
};

// Two columns of label/value pairs, no row borders — with Nº de historia
// dropped (internal bookkeeping, not meant for a patient-facing export) and
// Fecha de primera consulta added. A single divider (below, not between
// rows) closes off the whole block instead.
function datosPacienteColumns(
  patient: Patient,
  insuranceName: string | null,
  entries: ClinicalEntry[],
  holder: PatientRecordPdfData['holder'],
): Content {
  const holderName = holder ? `${holder.firstName} ${holder.lastName}` : null;
  // Un familiar a cargo suele no tener DNI propio: se muestra el del titular,
  // indicando que es suyo.
  const documentText =
    patient.documentId ??
    (holder?.documentId ? `${holder.documentId} (del titular)` : '—');
  // Both phones in one field, "-"-separated, instead of a separate
  // "Teléfono 2" row.
  const phones = [patient.phone, patient.phone2].filter(Boolean).join(' - ');

  const rows: [string, string][] = [
    ['Nombre', `${patient.firstName} ${patient.lastName}`],
    ['DNI', documentText],
    ...(holderName
      ? ([
          [
            'Titular',
            patient.holderRelationship
              ? `${holderName} (${HOLDER_RELATIONSHIP_LABEL[patient.holderRelationship]})`
              : holderName,
          ],
        ] as [string, string][])
      : []),
    ['Fecha de nacimiento', formatCalendarDate(patient.dateOfBirth)],
    ['Género', patient.gender ? GENDER_LABEL[patient.gender] : '—'],
    ['Teléfono', phones || '—'],
    ['Email', patient.email ?? '—'],
    [
      'Dirección',
      [patient.address, patient.postalCode, patient.city, patient.province]
        .filter(Boolean)
        .join(', ') || '—',
    ],
    ['Profesión', patient.profession ?? '—'],
    ['Aseguradora', insuranceName ?? '—'],
    ['Nº de seguro privado', patient.insuranceNumber ?? '—'],
    ['Fecha de primera consulta', firstConsultationDate(entries)],
  ];

  const perColumn = Math.ceil(rows.length / 2);
  const columnRows = [rows.slice(0, perColumn), rows.slice(perColumn)];

  return {
    columns: columnRows.map((chunk) => ({
      table: {
        widths: ['auto', '*'],
        body: chunk.map(([label, value]) => [
          { text: label, bold: true, fontSize: 9 },
          { text: value, fontSize: 9 },
        ]),
      },
      layout: 'noBorders',
    })),
    columnGap: 20,
  };
}

// A single comma-separated line rather than one bullet per item — this
// app's antecedente catalog is configurable per clinic (any name, any
// count), unlike the legacy system this template is modeled on, which
// printed a fixed grid of ~13 always-present fields with blanks for
// whichever weren't marked. A flowing list of just the ones actually
// marked is the natural equivalent, and reads fine for the short items
// (antecedente names, occasionally a short detalle) this is ever made of.
// Bloques que se pueden elegir al imprimir la ficha (el diálogo de
// "Imprimir" de la web los manda en ?sections=). La cabecera de la clínica
// sale siempre.
export const PATIENT_RECORD_SECTIONS = [
  'datos',
  'alergias',
  'antecedentesPersonales',
  'antecedentesFamiliares',
  'historia',
  'consultas',
] as const;
export type PatientRecordSection = (typeof PATIENT_RECORD_SECTIONS)[number];

// Lo que recepción no ve en pantalla tampoco sale en su PDF.
const CLINICAL_SECTIONS: readonly PatientRecordSection[] = [
  'antecedentesPersonales',
  'antecedentesFamiliares',
  'consultas',
];

// Sin parámetro (o sin ninguno válido) se imprime todo lo que el rol puede ver.
export function parsePatientRecordSections(
  raw: string | undefined,
  role: string,
): Set<PatientRecordSection> {
  const allowed = PATIENT_RECORD_SECTIONS.filter(
    (s) => role !== 'recepcion' || !CLINICAL_SECTIONS.includes(s),
  );
  const requested = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is PatientRecordSection =>
      (allowed as readonly string[]).includes(s),
    );
  return new Set(requested.length > 0 ? requested : allowed);
}

function plainOrDash(label: string, value: string | null): Content {
  return {
    text: [{ text: `${label}: `, bold: true }, value || '—'],
    fontSize: 9,
    margin: [0, 0, 0, 4],
  };
}

function antecedentesList(items: MarkedAntecedente[]): Content {
  if (items.length === 0) {
    return { text: 'Sin antecedentes marcados.', fontSize: 9, italics: true };
  }
  const text = items
    .map((item) =>
      item.detalle ? `${item.name} (${item.detalle})` : item.name,
    )
    .join(', ');
  return { text, fontSize: 9 };
}

// richTextToPdfContent([]) for an empty/null field — rendered as an em-dash
// instead of a blank gap, so an empty Motivo/Exploración/Tratamiento in a
// consulta block reads as "deliberately empty", not as a layout glitch.
function richOrDash(html: string | null | undefined): Content {
  const content = richTextToPdfContent(html);
  return content.length > 0
    ? { stack: content, fontSize: 9 }
    : { text: '—', fontSize: 9 };
}

// Shared by the end of "Datos del paciente" and between each consulta block
// below — a light horizontal rule spanning the page's content width (see
// clinic-header.util.ts's own CONTENT_WIDTH for where 515 comes from).
function divider(): Content {
  return {
    canvas: [
      {
        type: 'line',
        x1: 0,
        y1: 0,
        x2: 515,
        y2: 0,
        lineWidth: 0.5,
        lineColor: '#cccccc',
      },
    ],
    margin: [0, 10, 0, 6],
  };
}

// One block per consulta — Fecha, then Motivo at full width, then
// Exploración/Diagnóstico/Tratamiento stacked below it — rather than
// cramming all of that (now rich text, often several lines) into a 5-column
// table row. Mirrors the legacy template's own per-consulta block layout,
// which exists for the same reason: free-text fields don't fit a table.
//
// That block is the ORL template's (the original five fields, layout already
// tuned through several rounds of feedback) and stays exactly as it was.
// Any other template — and any field with data that the ORL block doesn't
// print — goes through templateFieldBlocks below instead.
const RICH_FIELDS: ConsultationField[] = [
  'chiefComplaint',
  'examinationFindings',
  'evolution',
  'treatment',
  'report',
];

function templateFieldBlocks(
  entry: ClinicalEntry,
  template: ConsultationTemplate,
  fields: ConsultationField[],
): Content[] {
  return fields.flatMap((field): Content[] => {
    const label = fieldLabel(template, field);
    if (RICH_FIELDS.includes(field)) {
      return [
        { text: label, bold: true, fontSize: 9 },
        { stack: [richOrDash(entry[field])], margin: [0, 2, 0, 4] },
      ];
    }
    const value = entry[field];
    if (!value) return [];
    return [
      {
        text: [{ text: `${label}: `, bold: true }, value],
        fontSize: 9,
        margin: [0, 0, 0, 4],
      },
    ];
  });
}

function visitDateLine(entry: ClinicalEntry): Content {
  return {
    text: [
      { text: 'Fecha de consulta: ', bold: true },
      formatClinicDate(entry.visitDate),
    ],
    fontSize: 9,
    margin: [0, 0, 0, 4],
  };
}

// Fields the ORL block below prints by itself (followUpNotes never was).
const ORL_BLOCK_FIELDS: ConsultationField[] = [
  'chiefComplaint',
  'examinationFindings',
  'diagnosis',
  'treatment',
  'followUpNotes',
];

function consultaBlock(
  entry: ClinicalEntry,
  template: ConsultationTemplate,
  customFields?: string[] | null,
): Content[] {
  const fields = visibleFields(template, entry, customFields);
  // Con campos marcados a medida el bloque fijo de ORL no sirve: cada campo
  // marcado sale con el formato genérico.
  if (template !== 'orl' || customFields) {
    return [
      divider(),
      visitDateLine(entry),
      ...templateFieldBlocks(entry, template, fields),
    ];
  }
  const extra = fields.filter((f) => !ORL_BLOCK_FIELDS.includes(f));
  return [
    ...orlConsultaBlock(entry),
    ...(extra.length > 0
      ? [
          { text: '', margin: [0, 4, 0, 0] } as Content,
          ...templateFieldBlocks(entry, template, extra),
        ]
      : []),
  ];
}

function orlConsultaBlock(entry: ClinicalEntry): Content[] {
  const blocks: Content[] = [
    divider(),
    visitDateLine(entry),
    { text: 'Motivo', bold: true, fontSize: 9 },
    { stack: [richOrDash(entry.chiefComplaint)], margin: [0, 2, 0, 4] },
  ];
  if (entry.diagnosis) {
    blocks.push({
      text: [{ text: 'Diagnóstico: ', bold: true }, entry.diagnosis],
      fontSize: 9,
      margin: [0, 0, 0, 4],
    });
  }
  blocks.push({
    columns: [
      {
        stack: [
          { text: 'Exploración', bold: true, fontSize: 9 },
          {
            stack: [richOrDash(entry.examinationFindings)],
            margin: [0, 2, 0, 0],
          },
        ],
      },
      {
        stack: [
          { text: 'Tratamiento', bold: true, fontSize: 9 },
          { stack: [richOrDash(entry.treatment)], margin: [0, 2, 0, 0] },
        ],
      },
    ],
    columnGap: 16,
  });
  return blocks;
}

function consultasList(
  entries: ClinicalEntry[],
  template: ConsultationTemplate,
  customFields?: string[] | null,
): Content {
  if (entries.length === 0) {
    return { text: 'Sin consultas todavía.', fontSize: 9, italics: true };
  }
  return {
    stack: entries.flatMap((e) => consultaBlock(e, template, customFields)),
  };
}

// The order here is exactly the one requested: Datos del paciente,
// Antecedentes personales, Antecedentes familiares, Historia clínica, and
// below it Consultas (Fecha/Motivo/Exploración/Diagnóstico/Tratamiento).
export function buildPatientRecordPdf(
  data: PatientRecordPdfData,
): TDocumentDefinitions {
  const { clinic, patient, insuranceName, entries } = data;
  const show = (section: PatientRecordSection) =>
    !data.sections || data.sections.has(section);

  return {
    info: {
      title: `Ficha de ${patient.firstName} ${patient.lastName}`,
    },
    content: [
      ...clinicHeader(clinic),

      ...(show('datos')
        ? [
            sectionTitle('Datos del paciente'),
            datosPacienteColumns(patient, insuranceName, entries, data.holder),
            divider(),
          ]
        : []),

      ...(show('alergias')
        ? [
            sectionTitle('Alergias y medicación'),
            // Sin texto, el estado: no es lo mismo «Sin alergias conocidas»
            // (comprobado) que «Sin preguntar».
            plainOrDash(
              'Alergias medicamentosas',
              patient.drugAllergies ||
                (patient.drugAllergiesStatus === 'sin_alergias'
                  ? 'Sin alergias conocidas'
                  : 'Sin preguntar'),
            ),
            plainOrDash('Medicación actual', patient.currentMedications),
          ]
        : []),

      ...(show('antecedentesPersonales')
        ? [
            sectionTitle('Antecedentes personales'),
            antecedentesList(data.personalAntecedentes),
          ]
        : []),

      ...(show('antecedentesFamiliares')
        ? [
            sectionTitle('Antecedentes familiares'),
            antecedentesList(data.familiarAntecedentes),
          ]
        : []),

      ...(show('historia')
        ? [
            sectionTitle('Historia clínica'),
            patient.notes
              ? richTextToPdfContent(patient.notes)
              : {
                  text: 'Sin historia clínica todavía.',
                  fontSize: 9,
                  italics: true,
                },
          ]
        : []),

      ...(show('consultas')
        ? [
            sectionTitle('Consultas'),
            consultasList(
              entries,
              data.consultationTemplate,
              data.consultationFields,
            ),
          ]
        : []),
    ],
  };
}
