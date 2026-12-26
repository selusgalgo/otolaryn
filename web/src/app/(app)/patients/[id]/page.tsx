import Link from "next/link";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { notFound } from "next/navigation";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  PaperClipIcon,
  PlusIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ClinicalEntryRowActions } from "@/components/clinical-entries/clinical-entry-row-actions";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { canWriteDraft, responsibleLabel } from "@/lib/consultation-people";
import { PatientTextFieldCard } from "@/components/patients/patient-text-field-card";
import { PatientAntecedentesCard } from "@/components/patients/patient-antecedentes-card";
import { PatientNotesCard } from "@/components/patients/patient-notes-card";
import {
  PatientAppointmentsCard,
  PatientNextAppointmentCard,
} from "@/components/patients/patient-appointments-card";
import {
  PatientConsentsCard,
  PrivacyNoticeBanner,
} from "@/components/patients/patient-consents-card";
import { PatientDataCard } from "@/components/patients/patient-data-card";
import { PatientIdentityCard } from "@/components/patients/patient-identity-card";
import { PrintPatientRecordDialog } from "@/components/patients/print-patient-record-dialog";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { StartConsultationButton } from "@/components/appointments/start-consultation-button";
import {
  consultationActionLabel,
  todaysOpenAppointment,
} from "@/lib/start-consultation";
import { ApiError, apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import {
  ConsultaWorkspace,
  OpenConsultaLink,
} from "@/components/clinical-entries/consulta-panel";
import { getClinicConsultationConfig } from "@/lib/clinic-consultation-template";
import { fieldLabel } from "@/lib/consultation-template";
import { getInsuranceOptions } from "@/lib/insurance";
import { buildPatientClinicalSummary } from "@/lib/patient-clinical-summary";
import { firstRecordGaps, isBlankRecord } from "@/lib/patient-first-record";
import { decodeJwtClaims } from "@/lib/jwt";
import { getPractitionerOptions } from "@/lib/practitioners";
import { getSessionToken } from "@/lib/session";
import type {
  AntecedenteType,
  Appointment,
  ClinicalEntry,
  Paginated,
  PatientConsentsView,
  Patient,
  PatientAntecedente,
} from "@/lib/types";
import { cn, stripHtml, truncateText } from "@/lib/utils";

// Topes de caracteres para que Fecha | Motivo | Doctor | Acciones quepan
// las cuatro sin que la fila crezca de alto — Motivo es rich text ya
// pasado por stripHtml, Doctor es "Dr. "/"Dra. " + el nombre completo.
const MOTIVO_MAX_CHARS = 60;
// 12 cortaba ya nombres normales ("Marcos Ibane…") aunque sobrara sitio.
const DOCTOR_NAME_MAX_CHARS = 24;
const CLINICAL_ENTRIES_PAGE_SIZE = 50;
// Bloque «Citas»: hasta 20 próximas (rara vez hay más) y las 10 pasadas más
// recientes.
const UPCOMING_APPOINTMENTS = 20;
const PAST_APPOINTMENTS = 10;
const DATE_PILL_CLASS =
  "inline-flex items-center rounded-full bg-sky-100 px-3 py-1 font-button text-button font-medium text-sky-700 hover:bg-sky-200";

// En la zona horaria de la clínica, no en la del proceso que pinta la
// página (el servidor): con el servidor en UTC una consulta de las 18:30
// salía a las 17:30, y una de madrugada, con el día anterior.
function formatDate(iso: string): string {
  return formatInClinicTimeZone(iso, { dateStyle: "medium" });
}

export default async function PatientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ entriesPage?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const requestedPage = Number.parseInt(query.entriesPage ?? "1", 10);
  const entriesPage =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  let patient: Patient;
  try {
    patient = await apiFetch<Patient>(`/patients/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      notFound();
    }
    throw err;
  }

  const me = await getCurrentUser();
  // recepcion can list Consultas (date and doctor, no clinical content) and
  // print their tratamiento/informe, but never create one — see
  // ClinicalEntriesController. Antecedentes stays clinical-only, excluded for
  // that role same as before.
  // Un profesional al que un administrador ha quitado la Agenda no puede
  // listar citas (AgendaAccessGuard da 403): la ficha no las pide y no
  // enseña ni «Próxima cita» ni «Citas».
  const canSeeAgenda = me.role !== "profesional" || me.agendaAccess;
  const now = new Date().toISOString();
  const [
    entries,
    practitioners,
    insuranceOptions,
    antecedentes,
    consultationConfig,
    appointments,
    consents,
  ] = await Promise.all([
    apiFetch<Paginated<ClinicalEntry>>(
      `/patients/${id}/clinical-entries?page=${entriesPage}&pageSize=${CLINICAL_ENTRIES_PAGE_SIZE}`,
    ),
    getPractitionerOptions(),
    getInsuranceOptions(),
    me.role === "recepcion"
      ? null
      : Promise.all([
          apiFetch<AntecedenteType[]>("/antecedente-types"),
          apiFetch<PatientAntecedente[]>(`/patients/${id}/antecedentes`),
        ]),
    getClinicConsultationConfig(),
    canSeeAgenda
      ? Promise.all([
          apiFetch<Paginated<Appointment>>(
            `/appointments?patientId=${id}&from=${encodeURIComponent(now)}&pageSize=${UPCOMING_APPOINTMENTS}`,
          ),
          apiFetch<Paginated<Appointment>>(
            `/appointments?patientId=${id}&to=${encodeURIComponent(now)}&order=desc&pageSize=${PAST_APPOINTMENTS}`,
          ),
        ])
      : null,
    apiFetch<PatientConsentsView>(`/patients/${id}/consents`),
  ]);
  const template = consultationConfig.template;
  const canCreateClinicalEntries = me.role !== "recepcion";
  // Adendas a una consulta cerrada: profesionales y administradores (también
  // sin «Pasa consulta»). Mismo criterio que la API (403 a recepción).
  const canAddAddenda = me.role === "admin" || me.role === "profesional";
  // Recepción ve qué consultas hay (fecha y médico) pero no su contenido.
  const canViewClinicalContent = me.role !== "recepcion";
  // Un administrador descarta borradores de otros; nadie elimina consultas
  // cerradas.
  const canDiscardOthersDrafts = me.role === "admin";
  const totalEntryPages = Math.max(
    1,
    Math.ceil(entries.total / entries.pageSize),
  );
  // Quién es el usuario actual, para saber qué borradores son suyos (los puede
  // continuar) frente a los de otros que solo ve un administrador. Se lee del
  // JWT de la cookie sin verificar la firma: es solo para decidir qué botón
  // mostrar — la API es la que impide editar un borrador ajeno.
  const meId = decodeJwtClaims(await getSessionToken())?.sub;

  const insuranceName = insuranceOptions.find(
    (o) => o.id === patient.insuranceEntityId,
  )?.label;
  const whatsappEnabled = (
    await apiFetch<{ enabled: boolean }>("/whatsapp-booking/feature-status")
  ).enabled;

  const fullName = `${patient.firstName} ${patient.lastName}`;
  // Paciente recién dado de alta (sin nada clínico): se ofrece rellenarlo
  // todo de una vez. antecedentes es null para recepción, que no lo ve.
  const recordGaps = antecedentes
    ? firstRecordGaps(patient, antecedentes[1])
    : [];
  const missingFields = new Intl.ListFormat("es").format(recordGaps);
  const upcoming = appointments?.[0];
  const past = appointments?.[1];
  // Con cita abierta hoy, la consulta sale de ella (al firmar queda
  // «Completada»); si no, «Nueva consulta» como siempre.
  const todaysAppointment =
    canCreateClinicalEntries && upcoming && past
      ? todaysOpenAppointment([...past.data, ...upcoming.data])
      : null;

  return (
    // Al abrir una consulta firmada se despliega su panel flotante a la
    // derecha, sobre la ficha oscurecida (ver ConsultaWorkspace).
    <ConsultaWorkspace
      patientId={id}
      entries={entries.data}
      template={template}
      enabledFields={consultationConfig.fields}
      canViewContent={canViewClinicalContent}
      canAddAddenda={canAddAddenda}
      clinicalSummary={
        antecedentes
          ? buildPatientClinicalSummary(
              patient,
              antecedentes[0],
              antecedentes[1],
            )
          : null
      }
    >
      {/* Izquierda: identidad y Datos del paciente. Derecha, de arriba a
        abajo: alergias y próxima cita; Consultas; Resumen clínico;
        Medicación; Antecedentes; Citas. */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <nav
            aria-label="Migas de pan"
            className="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Link
              href="/patients"
              className="hover:text-foreground hover:underline"
            >
              Pacientes
            </Link>
            <span aria-hidden>›</span>
            <span className="text-foreground">{fullName}</span>
          </nav>
          <div className="flex flex-wrap gap-2">
            {/* Registro de accesos de esta ficha: solo administración. */}
            {me.role === "admin" && (
              <Button asChild variant="ghost">
                <Link href={`/users/access-log?patientId=${id}`}>
                  <ShieldCheckIcon data-icon="inline-start" />
                  Ver quién ha accedido
                </Link>
              </Button>
            )}
            <PrintPatientRecordDialog
              patientId={id}
              canViewClinicalContent={canCreateClinicalEntries}
            />
            {/* El profesional pasa consulta; recepción, que no crea
              consultas, da citas. */}
            {canCreateClinicalEntries ? (
              todaysAppointment ? (
                <StartConsultationButton
                  appointmentId={todaysAppointment.id}
                  consultationStatus={todaysAppointment.consultationStatus}
                  label={`${consultationActionLabel(todaysAppointment.consultationStatus)} de las ${formatInClinicTimeZone(
                    todaysAppointment.scheduledAt,
                    { hour: "2-digit", minute: "2-digit" },
                  )}`}
                  size="default"
                  variant="default"
                />
              ) : (
                <Button asChild>
                  <Link href={`/patients/${id}/clinical-entries/new`}>
                    <PlusIcon data-icon="inline-start" />
                    Nueva consulta
                  </Link>
                </Button>
              )
            ) : (
              canSeeAgenda && (
                <NewAppointmentDialog
                  patient={{ id, name: fullName }}
                  practitioners={practitioners}
                />
              )
            )}
          </div>
        </div>

        <PrivacyNoticeBanner
          patientId={id}
          patientName={fullName}
          view={consents}
        />

        {recordGaps.length > 0 && !isBlankRecord(recordGaps) && (
          <p className="text-sm text-muted-foreground">
            Falta por rellenar: {missingFields}.{" "}
            <Link
              href={`/patients/${id}/first-record`}
              className="font-medium text-primary underline"
            >
              Completar primera ficha
            </Link>
          </p>
        )}
        {isBlankRecord(recordGaps) && (
          <div className="flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="font-medium text-sky-900">Ficha sin completar</p>
              <p className="text-sm text-sky-800">
                Faltan {missingFields}. Puedes rellenarlo todo de una vez.
              </p>
            </div>
            <Button asChild variant="outline" className="shrink-0">
              <Link href={`/patients/${id}/first-record`}>
                Completar primera ficha
              </Link>
            </Button>
          </div>
        )}

        {/* Dos columnas (lg+): a la izquierda, estrecha, quién es y sus
          datos; a la derecha, ancha, lo clínico y las citas. En móvil se
          apila identidad → lo clínico → datos, para que lo administrativo
          quede al final. La fila 1fr evita un hueco entre identidad y datos
          cuando la columna derecha es más alta. */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
          <div className="min-w-0 lg:col-span-5 lg:col-start-1 lg:row-start-1 xl:col-span-4 2xl:col-span-3">
            <PatientIdentityCard patient={patient} />
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 xl:col-span-8 xl:col-start-5 2xl:col-span-9 2xl:col-start-4">
            <div
              className={cn(
                "grid grid-cols-1 items-stretch gap-4",
                upcoming && "md:grid-cols-2",
              )}
            >
              <div className="min-w-0 *:h-full">
                <PatientTextFieldCard
                  patientId={id}
                  field="drugAllergies"
                  title="Alergias medicamentosas"
                  value={patient.drugAllergies}
                  emptyText="Sin alergias registradas."
                  alert
                  allergyStatus={{
                    status: patient.drugAllergiesStatus,
                    reviewedAt: patient.drugAllergiesReviewedAt,
                  }}
                />
              </div>
              {upcoming && (
                <div className="min-w-0 *:h-full">
                  <PatientNextAppointmentCard upcoming={upcoming} />
                </div>
              )}
            </div>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Consultas</CardTitle>
              </CardHeader>
              <CardContent>
                {entries.data.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Sin consultas todavía.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fecha</TableHead>
                        {/* "Motivo" (corto, como siempre) en ORL; en otra
                      plantilla, su propio nombre ("Enfermedad actual"). */}
                        {canViewClinicalContent && (
                          <TableHead>
                            {template === "orl"
                              ? "Motivo"
                              : fieldLabel(template, "chiefComplaint")}
                          </TableHead>
                        )}
                        <TableHead
                          className={
                            canViewClinicalContent
                              ? "hidden md:table-cell"
                              : undefined
                          }
                        >
                          Profesional
                        </TableHead>
                        <TableHead className="text-right">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {entries.data.map((entry) => {
                        // El doctor de la consulta es su profesional
                        // responsable (ver lib/consultation-people.ts).
                        const doctor = responsibleLabel(entry);
                        const isDraft = entry.status === "borrador";
                        const isOwnDraft =
                          isDraft && canWriteDraft(entry, meId);
                        return (
                          // Resaltada mientras su consulta está abierta en el panel.
                          <TableRow
                            key={entry.id}
                            className="has-[[aria-current=true]]:bg-sky-50"
                          >
                            <TableCell className="align-top whitespace-nowrap">
                              {/* Firmadas: se abren en el panel flotante. Borradores:
                            siguen en su página (autoguardado en el servidor). */}
                              {isDraft ? (
                                <Link
                                  href={`/patients/${id}/clinical-entries/${entry.id}`}
                                  className={DATE_PILL_CLASS}
                                >
                                  {formatDate(entry.visitDate)}
                                </Link>
                              ) : (
                                <OpenConsultaLink
                                  patientId={id}
                                  entryId={entry.id}
                                  className={DATE_PILL_CLASS}
                                >
                                  {formatDate(entry.visitDate)}
                                </OpenConsultaLink>
                              )}
                            </TableCell>
                            {/* whitespace-normal: las celdas no parten línea por
                            defecto y en móvil el motivo empujaba el ojo de
                            Acciones fuera de la tarjeta. */}
                            {canViewClinicalContent && (
                              <TableCell className="align-top whitespace-normal">
                                {isDraft && (
                                  <div className="mb-1">
                                    <DraftBadge
                                      savedAt={entry.draftUpdatedAt}
                                    />
                                  </div>
                                )}
                                <div>
                                  {entry.chiefComplaint
                                    ? truncateText(
                                        stripHtml(entry.chiefComplaint),
                                        MOTIVO_MAX_CHARS,
                                      )
                                    : isDraft && (
                                        <span className="text-muted-foreground">
                                          Sin motivo todavía
                                        </span>
                                      )}
                                </div>
                                {(entry.attachmentCount ?? 0) > 0 && (
                                  <div
                                    className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"
                                    title={`${entry.attachmentCount} archivo(s) adjunto(s)`}
                                  >
                                    <PaperClipIcon
                                      className="size-3.5"
                                      aria-hidden
                                    />
                                    {entry.attachmentCount}
                                  </div>
                                )}
                                {/* En escritorio el doctor vive en su propia
                            columna — en móvil, donde esa columna se
                            oculta, se muestra aquí debajo para no
                            perder el dato. */}
                                {doctor && (
                                  <div className="text-left text-xs font-bold text-muted-foreground md:hidden">
                                    {truncateText(
                                      doctor,
                                      DOCTOR_NAME_MAX_CHARS,
                                    )}
                                  </div>
                                )}
                              </TableCell>
                            )}
                            <TableCell
                              className={cn(
                                "align-top font-bold",
                                canViewClinicalContent
                                  ? "hidden md:table-cell"
                                  : "whitespace-normal",
                              )}
                            >
                              {doctor
                                ? truncateText(doctor, DOCTOR_NAME_MAX_CHARS)
                                : "—"}
                            </TableCell>
                            <TableCell className="align-top whitespace-nowrap">
                              <div className="py-1">
                                <div className="flex h-lh items-center justify-end text-button">
                                  {isOwnDraft ? (
                                    <Button asChild size="sm" variant="outline">
                                      <Link
                                        href={`/patients/${id}/clinical-entries/${entry.id}`}
                                      >
                                        Continuar
                                      </Link>
                                    </Button>
                                  ) : isDraft ? (
                                    <Button
                                      asChild
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label="Ver este borrador"
                                    >
                                      <Link
                                        href={`/patients/${id}/clinical-entries/${entry.id}`}
                                      >
                                        <EyeIcon />
                                      </Link>
                                    </Button>
                                  ) : (
                                    <Button
                                      asChild
                                      variant="ghost"
                                      size="icon-sm"
                                    >
                                      <OpenConsultaLink
                                        patientId={id}
                                        entryId={entry.id}
                                        aria-label="Ver esta consulta"
                                      >
                                        <EyeIcon />
                                      </OpenConsultaLink>
                                    </Button>
                                  )}
                                  {/* Una consulta cerrada no se elimina (fase 2);
                            solo los borradores conservan «Descartar». */}
                                  {isDraft && (
                                    <ClinicalEntryRowActions
                                      patientId={id}
                                      entryId={entry.id}
                                      canDiscard={
                                        isOwnDraft || canDiscardOthersDrafts
                                      }
                                    />
                                  )}
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
                {entries.total > entries.pageSize && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                    <span className="text-sm text-muted-foreground">
                      Página {entries.page} de {totalEntryPages} ·{" "}
                      {entries.total} consultas
                    </span>
                    <div className="flex gap-2">
                      {entries.page > 1 && (
                        <Button asChild size="sm" variant="outline">
                          <Link
                            href={`/patients/${id}?entriesPage=${entries.page - 1}`}
                          >
                            <ChevronLeftIcon data-icon="inline-start" />
                            Más recientes
                          </Link>
                        </Button>
                      )}
                      {entries.page < totalEntryPages && (
                        <Button asChild size="sm" variant="outline">
                          <Link
                            href={`/patients/${id}?entriesPage=${entries.page + 1}`}
                          >
                            Ver consultas anteriores
                            <ChevronRightIcon data-icon="inline-end" />
                          </Link>
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <PatientNotesCard patientId={id} notes={patient.notes} />

            <PatientTextFieldCard
              patientId={id}
              field="currentMedications"
              title="Medicación actual"
              value={patient.currentMedications}
              emptyText="Sin medicación registrada."
            />

            {/* Antecedentes personales y familiares (solo admin/profesional,
          que tienen acceso clínico), uno al lado del otro solo en
          pantallas muy anchas: por debajo, el campo de detalle del modo
          edición se queda sin sitio. */}
            {antecedentes !== null && (
              <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-12">
                <div className="min-w-0 2xl:col-span-6">
                  <PatientAntecedentesCard
                    patientId={id}
                    category="personal"
                    title="Antecedentes personales"
                    types={antecedentes[0].filter(
                      (t) => t.category === "personal",
                    )}
                    initialMarked={antecedentes[1]}
                  />
                </div>
                <div className="min-w-0 2xl:col-span-6">
                  <PatientAntecedentesCard
                    patientId={id}
                    category="familiar"
                    title="Antecedentes familiares"
                    types={antecedentes[0].filter(
                      (t) => t.category === "familiar",
                    )}
                    initialMarked={antecedentes[1]}
                  />
                </div>
              </div>
            )}

            {upcoming && past && (
              <PatientAppointmentsCard
                patient={{ id, name: fullName }}
                upcoming={upcoming}
                past={past}
                practitioners={practitioners}
                onlyOwn={me.role === "profesional"}
              />
            )}
          </div>

          <div className="min-w-0 lg:col-span-5 lg:col-start-1 lg:row-start-2 xl:col-span-4 2xl:col-span-3">
            <div className="space-y-4">
              <PatientDataCard
                patient={patient}
                insuranceOptions={insuranceOptions}
                insuranceName={insuranceName}
                whatsappEnabled={whatsappEnabled}
              />
              <PatientConsentsCard
                patientId={id}
                patientName={fullName}
                view={consents}
                isAdmin={me.role === "admin"}
              />
            </div>
          </div>
        </div>
      </div>
    </ConsultaWorkspace>
  );
}
