import Link from "next/link";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { notFound } from "next/navigation";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  PaperClipIcon,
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
import { PatientProfileSection } from "@/components/patients/patient-profile-section";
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
import { decodeJwtClaims } from "@/lib/jwt";
import { getPractitionerOptions } from "@/lib/practitioners";
import { getSessionToken } from "@/lib/session";
import type {
  AntecedenteType,
  ClinicalEntry,
  Paginated,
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
  const [
    entries,
    practitioners,
    insuranceOptions,
    antecedentes,
    consultationConfig,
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
  ]);
  const template = consultationConfig.template;
  const canCreateClinicalEntries = me.role !== "recepcion";
  // Mismo criterio que la página de la consulta (el backend ya 403 a recepción).
  const canEditClinicalEntries =
    me.role === "admin" || me.role === "profesional";
  // Recepción ve qué consultas hay (fecha y médico) pero no su contenido.
  const canViewClinicalContent = me.role !== "recepcion";
  const canDeleteClinicalEntries = me.role === "admin";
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

  return (
    // Al abrir una consulta firmada se despliega su panel flotante a la
    // derecha, sobre la ficha oscurecida (ver ConsultaWorkspace).
    <ConsultaWorkspace
      patientId={id}
      entries={entries.data}
      template={template}
      enabledFields={consultationConfig.fields}
      canViewContent={canViewClinicalContent}
      canEdit={canEditClinicalEntries}
      canDelete={canDeleteClinicalEntries}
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
      <div className="space-y-4">
        <PatientProfileSection
          patient={patient}
          insuranceOptions={insuranceOptions}
          insuranceName={insuranceName}
          practitionerOptions={practitioners}
          whatsappEnabled={whatsappEnabled}
          canCreateClinicalEntries={canCreateClinicalEntries}
        >
          {/* Columna derecha, de arriba a abajo: Antecedentes personales y
            familiares (solo admin/profesional, que tienen acceso clínico)
            uno al lado del otro solo en pantallas muy anchas (2xl: por
            debajo, el campo de detalle del modo edición se queda sin
            sitio), Consultas (visible para los tres roles, aunque
            recepción solo ve la fecha y el médico) y, cerrando,
            Historia clínica (texto libre). */}
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
            <div className="min-w-0 md:col-span-6">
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
            <div className="min-w-0 md:col-span-6">
              <PatientTextFieldCard
                patientId={id}
                field="currentMedications"
                title="Medicación actual"
                value={patient.currentMedications}
                emptyText="Sin medicación registrada."
              />
            </div>
          </div>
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

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Consultas</CardTitle>
            </CardHeader>
            <CardContent>
              {entries.data.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sin entradas todavía.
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
                        Doctor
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
                      const isOwnDraft = isDraft && canWriteDraft(entry, meId);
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
                                  <DraftBadge savedAt={entry.draftUpdatedAt} />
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
                                  {truncateText(doctor, DOCTOR_NAME_MAX_CHARS)}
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
                                {/* Las consultas firmadas ya no se eliminan desde la
                              lista; solo los borradores conservan "Descartar". */}
                                {isDraft && (
                                  <ClinicalEntryRowActions
                                    patientId={id}
                                    entryId={entry.id}
                                    canDelete={false}
                                    isDraft
                                    canDiscard={
                                      isOwnDraft || canDeleteClinicalEntries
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
                    Página {entries.page} de {totalEntryPages} · {entries.total}{" "}
                    consultas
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
        </PatientProfileSection>
      </div>
    </ConsultaWorkspace>
  );
}
