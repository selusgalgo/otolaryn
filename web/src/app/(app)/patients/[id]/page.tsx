import { HeartIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { notFound } from "next/navigation";
import { PlusIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PatientAllergiesStrip } from "@/components/patients/patient-allergies-strip";
import { PatientAntecedentesRow } from "@/components/patients/patient-antecedentes-row";
import { PatientHistoryCard } from "@/components/patients/patient-history-card";
import { PatientMedicationRow } from "@/components/patients/patient-medication-row";
import { PatientNotesRow } from "@/components/patients/patient-notes-row";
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
import { ConsultaWorkspace } from "@/components/clinical-entries/consulta-panel";
import { getClinicConsultationConfig } from "@/lib/clinic-consultation-template";
import { getInsuranceOptions } from "@/lib/insurance";
import { buildPatientClinicalSummary } from "@/lib/patient-clinical-summary";
import { firstRecordGaps, isBlankRecord } from "@/lib/patient-first-record";
import { buildPatientHistory } from "@/lib/patient-history";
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
import { Notice } from "@/components/ui/notice";

const CLINICAL_ENTRIES_PAGE_SIZE = 50;
// Hasta 20 citas por llegar (rara vez hay más) y las 100 pasadas más recientes,
// el máximo que da la API de una vez.
const UPCOMING_APPOINTMENTS = 20;
const PAST_APPOINTMENTS = 100;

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
  // enseña ninguna.
  const canSeeAgenda = me.role !== "profesional" || me.agendaAccess;
  const now = new Date().toISOString();
  const [
    entries,
    previousPageEnd,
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
    // La última consulta de la página anterior: desde ella siguen las citas.
    entriesPage > 1
      ? apiFetch<Paginated<ClinicalEntry>>(
          `/patients/${id}/clinical-entries?page=${(entriesPage - 1) * CLINICAL_ENTRIES_PAGE_SIZE}&pageSize=1`,
        )
      : null,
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
  const citas = appointments && {
    upcoming: appointments[0],
    past: appointments[1],
  };
  const history = buildPatientHistory({
    entries,
    appointments: citas,
    after: previousPageEnd?.data[0],
  });
  // Con cita abierta hoy, la consulta sale de ella (al firmar queda
  // «Completada»); si no, «Nueva consulta» como siempre.
  const todaysAppointment =
    canCreateClinicalEntries && citas
      ? todaysOpenAppointment([...citas.past.data, ...citas.upcoming.data])
      : null;
  // Un solo botón azul: pasar consulta o, en recepción, dar cita.
  const actions = (
    <>
      {canCreateClinicalEntries &&
        (todaysAppointment ? (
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
        ))}
      {canSeeAgenda && (
        <NewAppointmentDialog
          patient={{ id, name: fullName }}
          practitioners={practitioners}
          triggerLabel="Dar cita"
          triggerVariant={canCreateClinicalEntries ? "outline" : "default"}
        />
      )}
    </>
  );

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
      {/* Izquierda: quién es, qué se hace con él y sus datos. Derecha:
        alergias (fijas arriba), Historia y Datos clínicos. */}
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
          </div>
        </div>

        <PrivacyNoticeBanner
          patientId={id}
          patientName={fullName}
          view={consents}
        />

        {isBlankRecord(recordGaps) && (
          <Notice
            title="Ficha sin completar"
            action={
              <Button asChild variant="outline">
                <Link href={`/patients/${id}/first-record`}>
                  Completar primera ficha
                </Link>
              </Button>
            }
          >
            <p>Faltan {missingFields}. Puedes rellenarlo todo de una vez.</p>
          </Notice>
        )}

        {/* Dos columnas (lg+): a la izquierda, estrecha, quién es y sus
          datos; a la derecha, ancha, lo clínico y las citas. En móvil se
          apila identidad → lo clínico → datos, para que lo administrativo
          quede al final. La fila 1fr evita un hueco entre identidad y datos
          cuando la columna derecha es más alta. */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
          <div className="min-w-0 lg:col-span-5 lg:col-start-1 lg:row-start-1 xl:col-span-4 2xl:col-span-3">
            <PatientIdentityCard patient={patient} actions={actions} />
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 xl:col-span-8 xl:col-start-5 2xl:col-span-9 2xl:col-start-4">
            <PatientAllergiesStrip
              patientId={id}
              value={patient.drugAllergies}
              status={patient.drugAllergiesStatus}
              reviewedAt={patient.drugAllergiesReviewedAt}
            />

            <PatientHistoryCard
              patientId={id}
              history={history}
              entries={entries}
              appointments={citas}
              viewer={{
                id: meId,
                canViewContent: canViewClinicalContent,
                canDiscardOthersDrafts: me.role === "admin",
                onlyOwnAppointments: me.role === "profesional",
              }}
            />

            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-x-4">
                <CardTitle icon={HeartIcon} accent="teal">
                  <h2 className="text-base">Datos clínicos</h2>
                </CardTitle>
                {recordGaps.length > 0 && !isBlankRecord(recordGaps) && (
                  <Link
                    href={`/patients/${id}/first-record`}
                    className="text-primary underline underline-offset-2"
                  >
                    Completar lo que falta
                  </Link>
                )}
              </CardHeader>
              <CardContent className="overflow-hidden p-0 *:first:border-t-0">
                <PatientNotesRow patientId={id} notes={patient.notes} />
                <PatientMedicationRow
                  patientId={id}
                  value={patient.currentMedications}
                />
                {/* Antecedentes: solo quien tiene acceso clínico. */}
                {antecedentes !== null &&
                  (["personal", "familiar"] as const).map((category) => (
                    <PatientAntecedentesRow
                      key={category}
                      patientId={id}
                      category={category}
                      title={
                        category === "personal"
                          ? "Antecedentes personales"
                          : "Antecedentes familiares"
                      }
                      types={antecedentes[0].filter(
                        (t) => t.category === category,
                      )}
                      initialMarked={antecedentes[1]}
                    />
                  ))}
              </CardContent>
            </Card>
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
