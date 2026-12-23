import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Brackets, QueryFailedError } from 'typeorm';
import type {
  ImportJobProgress,
  RowOutcome,
} from '../import-jobs/import-jobs.service';
import { ImportJobsService } from '../import-jobs/import-jobs.service';
import { Tenant } from '../iam/entities/tenant.entity';
import { type Honorific, User } from '../iam/entities/user.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { passesConsultationSql } from '../iam/practitioner.util';
import {
  ClinicalEntryPractitionerService,
  type ResponsibleOptions,
} from './clinical-entry-practitioner.service';
import { InsuranceService } from '../insurance/insurance.service';
import { Patient } from '../patients/entities/patient.entity';
import { PaginatedResult, PatientsService } from '../patients/patients.service';
import { namesLookRelated } from '../shared/name-similarity.util';
import {
  plainTextToRichText,
  sanitizeRichText,
} from '../shared/rich-text.util';
import { TenancyContext } from '../tenancy/tenancy-context';
import type { ClinicalEntryImportRow } from './clinical-entries-csv.util';
import {
  CONSULTATION_TEMPLATES,
  type ConsultationField,
  type ConsultationTemplate,
  DEFAULT_CONSULTATION_TEMPLATE,
  resolveFields,
} from './consultation-template';
import { canSeeDraft } from './clinical-entry-draft.util';
import { CreateClinicalEntryDto } from './dto/create-clinical-entry.dto';
import { UpdateClinicalEntryDto } from './dto/update-clinical-entry.dto';
import { ClinicalEntry } from './entities/clinical-entry.entity';
import { clinicLocalToUtc } from '../shared/clinic-time.util';
import {
  ClinicalEntryRevision,
  type ClinicalEntryChanges,
} from './entities/clinical-entry-revision.entity';

const UNIQUE_VIOLATION = '23505';

// A bare "YYYY-MM-DD" (no time part — every consulta imported from
// consultas.xls is this shape, since FECHA never carries a real time of
// day) parsed with `new Date(...)` is treated as UTC midnight, which
// renders as 01:00/02:00 in Spain depending on DST — an oddly specific-
// looking time for something that's actually "no real time known".
// Appending a fixed 10:00 in the clinic's own time (a plausible mid-morning
// consult time; not the process's local time, which is UTC in production
// and showed it as 11:00 or 12:00) reads as the obviously-a-placeholder
// value it is instead of looking like real data. A value that already
// carries its own time (every manual "Nueva consulta" from the UI, sent as
// a UTC instant) passes through untouched.
export function toVisitDate(visitDate: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(visitDate)
    ? clinicLocalToUtc(visitDate, '10:00')
    : new Date(visitDate);
}

// Recepción ve que hubo una consulta (fecha y médico) y puede imprimir el
// tratamiento o el informe para entregarlo, pero no lee el contenido clínico
// en pantalla: estos campos le llegan vacíos.
const CLINICAL_CONTENT_FIELDS = [
  'chiefComplaint',
  'examinationFindings',
  'diagnosis',
  'treatment',
  'followUpNotes',
  'evolution',
  'report',
  'referringDoctor',
] as const;

export function redactClinicalContentFor<T extends ClinicalEntry>(
  entry: T,
  viewer: { role: string },
): T & { hasTreatment?: boolean; hasReport?: boolean } {
  if (viewer.role !== 'recepcion') return entry;
  // Sin el texto, recepción necesita saber al menos si hay algo que imprimir.
  const redacted = {
    ...entry,
    hasTreatment: !!entry.treatment,
    hasReport: !!entry.report,
  };
  for (const field of CLINICAL_CONTENT_FIELDS) {
    (redacted as unknown as Record<string, unknown>)[field] = null;
  }
  return redacted;
}

@Injectable()
export class ClinicalEntriesService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly patients: PatientsService,
    private readonly insurance: InsuranceService,
    private readonly importJobs: ImportJobsService,
    private readonly practitioners: ClinicalEntryPractitionerService,
  ) {}

  // iam.tenants no tiene RLS: se filtra siempre por la clínica de la petición.
  // Va por la conexión que la petición ya retiene y no con @InjectRepository,
  // que pediría otra.
  private currentTenant(): Promise<Tenant | null> {
    return this.tenancyContext.manager.findOne(Tenant, {
      where: { id: this.tenancyContext.tenantId },
    });
  }

  // Plantilla de consulta de la clínica de esta petición — el importador
  // de Consultas solo ofrece/importa los campos que esa plantilla usa.
  async getConsultationTemplate(): Promise<ConsultationTemplate> {
    const tenant = await this.currentTenant();
    const template = tenant?.consultationTemplate;
    return template && CONSULTATION_TEMPLATES.includes(template)
      ? template
      : DEFAULT_CONSULTATION_TEMPLATE;
  }

  // Plantilla + campos efectivos de la clínica (los marcados por superadmin
  // o, sin marcar, los de la plantilla).
  async getConsultationConfig(): Promise<{
    template: ConsultationTemplate;
    fields: ConsultationField[];
  }> {
    const template = await this.getConsultationTemplate();
    const tenant = await this.currentTenant();
    return {
      template,
      fields: resolveFields(template, tenant?.consultationFields),
    };
  }

  private get repo() {
    // No explicit WHERE tenant_id here on purpose: RLS is what must filter
    // this, not application code remembering to.
    return this.tenancyContext.manager.getRepository(ClinicalEntry);
  }

  async create(
    patientId: string,
    author: Pick<CurrentUserPayload, 'userId' | 'role' | 'staffFunction'>,
    dto: CreateClinicalEntryDto,
  ): Promise<ClinicalEntry> {
    // Throws NotFoundException if the patient doesn't exist or belongs to
    // another tenant (RLS hides it either way) — this is also what makes
    // the FK on (patient_id, tenant_id) succeed below.
    await this.patients.findOne(patientId);

    const visitDate = dto.visitDate ? toVisitDate(dto.visitDate) : new Date();
    // Quien la escribe (author) y el profesional responsable pueden ser
    // distintos: ver ClinicalEntryPractitionerService.
    const practitionerUserId = await this.practitioners.resolve(
      patientId,
      visitDate,
      author,
      dto.practitionerId,
    );

    // Motivo/Exploración/Tratamiento are edited as rich text (Tiptap) —
    // sanitized here, not just trusted from the client.
    const entry = this.repo.create({
      tenantId: this.tenancyContext.tenantId,
      patientId,
      authorUserId: author.userId,
      practitionerUserId,
      chiefComplaint: sanitizeRichText(dto.chiefComplaint),
      examinationFindings: dto.examinationFindings
        ? sanitizeRichText(dto.examinationFindings)
        : null,
      diagnosis: dto.diagnosis ?? null,
      treatment: dto.treatment ? sanitizeRichText(dto.treatment) : null,
      followUpNotes: dto.followUpNotes ?? null,
      evolution: dto.evolution ? sanitizeRichText(dto.evolution) : null,
      report: dto.report ? sanitizeRichText(dto.report) : null,
      referringDoctor: dto.referringDoctor || null,
      visitDate,
    });
    return this.repo.save(entry);
  }

  // Selector «Profesional responsable» del formulario: quién puede serlo y
  // cuál dejar elegido (ver ClinicalEntryPractitionerService.suggest).
  async responsibleOptions(
    patientId: string,
    visitDate: string | undefined,
    viewer: Pick<CurrentUserPayload, 'userId' | 'role' | 'staffFunction'>,
  ): Promise<ResponsibleOptions> {
    await this.patients.findOne(patientId);
    const [suggestion, options] = await Promise.all([
      this.practitioners.suggest(
        patientId,
        visitDate ? toVisitDate(visitDate) : new Date(),
        viewer,
      ),
      this.practitioners.options(),
    ]);
    return { ...suggestion, options };
  }

  // Sugerencias para "Doctor que lo envía": los nombres ya usados en esta
  // clínica (RLS filtra el tenant), los más frecuentes primero. Sin catálogo
  // aparte — el campo sigue siendo texto libre, esto solo evita escribir el
  // mismo nombre de veinte maneras distintas.
  async findReferringDoctors(): Promise<string[]> {
    const rows = await this.repo
      .createQueryBuilder('ce')
      .select('ce.referringDoctor', 'name')
      .addSelect('COUNT(*)', 'uses')
      .where('ce.referringDoctor IS NOT NULL')
      .andWhere("ce.status = 'firmada'")
      .groupBy('ce.referringDoctor')
      .orderBy('uses', 'DESC')
      .addOrderBy('ce.referringDoctor', 'ASC')
      .limit(200)
      .getRawMany<{ name: string }>();
    return rows.map((r) => r.name);
  }

  // Imports consultas.xls-shaped rows, relating each to a patient by
  // legacy_id (NUMHISTORIA) instead of by name — the same "never match on
  // a name, it's ambiguous" rule the Pacientes importer follows for its
  // own legacy_id. A row is skipped (never a hard failure for the whole
  // batch) whenever something it needs doesn't resolve: no motivo, no
  // matching patient, or no doctor mapped to a real user — author_user_id
  // is NOT NULL on clinical_entries, so a consulta with nobody to
  // attribute it to genuinely can't be created.
  //
  // legacyId on the created row is the 1-based row index within this
  // file (see ClinicalEntry entity/migration comment) — re-running the
  // same file is idempotent because of it: a row already imported hits
  // the (tenant_id, legacy_id) unique index and gets reported as skipped
  // instead of duplicated.
  async startBulkImportJob(
    rows: ClinicalEntryImportRow[],
    doctorMapping: Record<string, string>,
  ): Promise<ImportJobProgress> {
    await this.assertUsersInOwnTenant(Object.values(doctorMapping));
    return this.importJobs.create('clinical-entries', rows, {
      doctorMapping,
    });
  }

  // The doctor mapping comes from the client. iam.users has no RLS and the
  // author FK doesn't look at the tenant, so without this an admin could
  // attribute imported consultas to another clinic's user (and learn their
  // name through the author join). Cada médico del fichero pasa a ser el
  // profesional responsable de sus consultas, así que tiene que pasar consulta
  // (aunque esté desactivado: se importan consultas antiguas).
  private async assertUsersInOwnTenant(userIds: string[]): Promise<void> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return;
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!ids.every((id) => typeof id === 'string' && uuid.test(id))) {
      throw new BadRequestException('El mapeo de médicos no es válido');
    }
    const found: Array<{ id: string }> =
      await this.tenancyContext.manager.query(
        'SELECT id FROM iam.users WHERE tenant_id = $1 AND id = ANY($2::uuid[])',
        [this.tenancyContext.tenantId, ids],
      );
    if (found.length !== ids.length) {
      throw new BadRequestException(
        'El mapeo de médicos incluye usuarios que no son de esta clínica',
      );
    }
    const practitioners: Array<{ id: string }> =
      await this.tenancyContext.manager.query(
        `SELECT id FROM iam.users u WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND ${passesConsultationSql('u')}`,
        [this.tenancyContext.tenantId, ids],
      );
    if (practitioners.length !== ids.length) {
      throw new BadRequestException(
        'El mapeo de médicos incluye usuarios que no pasan consulta',
      );
    }
  }

  async continueBulkImportJob(
    jobId: string,
    batchSize: number,
  ): Promise<ImportJobProgress> {
    // Scoped to this one batch/request, not the whole job (see
    // PatientsService.continueBulkImportJob for the same trade-off).
    const patientCache = new Map<string, Patient | null>();
    const insuranceCache = new Map<string, string>();
    return this.importJobs.advance<ClinicalEntryImportRow>(
      jobId,
      'clinical-entries',
      batchSize,
      (row, rowNumber, extra) =>
        this.importRow(row, rowNumber, extra, patientCache, insuranceCache),
    );
  }

  // Same per-row logic the old synchronous bulkImport ran inline, now one
  // row at a time on behalf of ImportJobsService.advance(). A row is
  // skipped (never a hard failure for the whole batch) whenever something
  // it needs doesn't resolve: no motivo, no matching patient, or no
  // doctor mapped to a real user — author_user_id is NOT NULL on
  // clinical_entries, so a consulta with nobody to attribute it to
  // genuinely can't be created.
  //
  // legacyId on the created row is the 1-based row index within the
  // original file (see ClinicalEntry entity/migration comment) —
  // re-running the same file is idempotent because of it: a row already
  // imported hits the (tenant_id, legacy_id) unique index and gets
  // reported as skipped instead of duplicated.
  private async importRow(
    row: ClinicalEntryImportRow,
    rowNumber: number,
    extra: Record<string, unknown> | null,
    patientCache: Map<string, Patient | null>,
    insuranceCache: Map<string, string>,
  ): Promise<RowOutcome> {
    if (!row.chiefComplaint) {
      return { created: false, reason: 'Falta el motivo de la consulta' };
    }
    if (!row.patientLegacyId) {
      return {
        created: false,
        reason: 'Falta el nº de historia del paciente',
      };
    }
    let patient = patientCache.get(row.patientLegacyId);
    if (patient === undefined) {
      patient = await this.patients.findByLegacyId(row.patientLegacyId);
      patientCache.set(row.patientLegacyId, patient);
    }
    if (!patient) {
      return {
        created: false,
        reason: `No existe ningún paciente con el nº de historia "${row.patientLegacyId}" — impórtalo primero desde Pacientes`,
      };
    }

    // The legacy source itself isn't reliable: the same NUMHISTORIA can
    // point to a different person in pacientes.xls than in consultas.xls
    // (the legacy system reused/reassigned historia numbers over the
    // years — confirmed against a real sample of both files). legacy_id
    // resolution above is exact and correct; this is a sanity check on
    // top of it, not a replacement — if the row's own name looks nothing
    // like the patient that legacy_id resolved to, skip it for manual
    // review instead of silently attaching it to the wrong person.
    if (row.patientFirstName || row.patientLastName) {
      const rowName = [row.patientFirstName, row.patientLastName]
        .filter(Boolean)
        .join(' ');
      const patientName = `${patient.firstName} ${patient.lastName}`;
      if (!namesLookRelated(rowName, patientName)) {
        return {
          created: false,
          reason: `El nombre "${rowName}" no coincide con el paciente "${patientName}" (nº de historia "${row.patientLegacyId}") — revisa el nº de historia`,
        };
      }
    }

    const doctorMapping =
      (extra?.doctorMapping as Record<string, string> | undefined) ?? {};
    // Object.hasOwn: doctorName comes from the uploaded file, and a plain
    // index would resolve names like "constructor" to inherited properties.
    const authorUserId =
      row.doctorName && Object.hasOwn(doctorMapping, row.doctorName)
        ? doctorMapping[row.doctorName]
        : undefined;
    if (!authorUserId) {
      return {
        created: false,
        reason: row.doctorName
          ? `El médico "${row.doctorName}" no está asignado a ningún profesional`
          : 'Falta el médico de la consulta',
      };
    }

    // Resolved (and created if new) before the SAVEPOINT below, same as
    // the Pacientes importer — an aseguradora added to the catalog this
    // way is real catalog data, not tied to whether this row ends up
    // skipped for an unrelated reason.
    let insuranceEntityId: string | undefined;
    if (row.insuranceEntityName) {
      const cacheKey = row.insuranceEntityName.trim().toLowerCase();
      insuranceEntityId = insuranceCache.get(cacheKey);
      if (!insuranceEntityId) {
        insuranceEntityId = await this.insurance.findOrCreateByName(
          row.insuranceEntityName,
        );
        insuranceCache.set(cacheKey, insuranceEntityId);
      }
    }

    // Each batch already runs inside its own transaction
    // (TenantContextInterceptor, one per HTTP request) — without a
    // SAVEPOINT per row, one row's unique-constraint violation (a
    // re-imported legacy_id) aborts that transaction at the Postgres
    // level, and every row after it in the same batch fails too even
    // though nothing is wrong with them.
    await this.repo.query('SAVEPOINT row_import');
    try {
      // consultas.xls cells are plain text, not the HTML the rich-text
      // editors (Motivo/Exploración/Tratamiento/Evolución/Informe) produce
      // — converted here (newlines -> <br>) same as the Pacientes
      // importer's own Notas. Diagnóstico/Notas de seguimiento son texto
      // plano de varias líneas y Doctor que lo envía una sola línea: se
      // guardan tal cual. Qué campos trae la fila ya lo decidió la
      // plantilla de la clínica al leer el fichero (parseClinicalEntriesFile).
      const rich = (text?: string) => (text ? plainTextToRichText(text) : null);
      const entry = this.repo.create({
        tenantId: this.tenancyContext.tenantId,
        patientId: patient.id,
        authorUserId,
        practitionerUserId: authorUserId,
        chiefComplaint: plainTextToRichText(row.chiefComplaint),
        examinationFindings: rich(row.examinationFindings),
        diagnosis: row.diagnosis?.trim() || null,
        treatment: rich(row.treatment),
        followUpNotes: row.followUpNotes?.trim() || null,
        evolution: rich(row.evolution),
        report: rich(row.report),
        referringDoctor:
          row.referringDoctor?.replace(/\s+/g, ' ').trim() || null,
        visitDate: row.visitDate ? toVisitDate(row.visitDate) : new Date(),
        insuranceEntityId: insuranceEntityId ?? null,
        legacyId: String(rowNumber),
      });
      await this.repo.save(entry);
      await this.repo.query('RELEASE SAVEPOINT row_import');
      return { created: true };
    } catch (err) {
      await this.repo.query('ROLLBACK TO SAVEPOINT row_import');
      if (
        err instanceof QueryFailedError &&
        (err as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        return {
          created: false,
          reason: 'Esta fila ya se había importado antes',
        };
      }
      throw err;
    }
  }

  // authorName is joined in here (not resolved client-side from the
  // "bookable" practitioner picker list) specifically so a deactivated
  // profesional's name still shows up correctly on their past consultas —
  // GET /users?bookable=true deliberately excludes deactivated users (see
  // UsersService.findAll), which is right for "who can I book a new
  // appointment with" but wrong for "who actually saw this patient before".
  //
  // Los borradores (ver ClinicalEntryDraftsService) salen en este mismo listado
  // con status 'borrador', pero solo para su autor y para los administradores —
  // recepción y otros profesionales no los ven.
  async findAllForPatient(
    patientId: string,
    page: number,
    pageSize: number,
    viewer: { userId: string; role: string },
  ): Promise<
    PaginatedResult<
      ClinicalEntry & {
        authorName: string | null;
        authorHonorific: Honorific | null;
        practitionerName: string | null;
        practitionerHonorific: Honorific | null;
        attachmentCount: number;
      }
    >
  > {
    await this.patients.findOne(patientId);

    const qb = this.repo
      .createQueryBuilder('ce')
      .leftJoin(
        User,
        'author',
        'author.id = ce.authorUserId AND author.tenantId = ce.tenantId',
      )
      .addSelect(
        "NULLIF(TRIM(CONCAT(author.firstName, ' ', author.lastName)), '')",
        'authorName',
      )
      .addSelect('author.honorific', 'authorHonorific')
      .leftJoin(
        User,
        'practitioner',
        'practitioner.id = ce.practitionerUserId AND practitioner.tenantId = ce.tenantId',
      )
      .addSelect(
        "NULLIF(TRIM(CONCAT(practitioner.firstName, ' ', practitioner.lastName)), '')",
        'practitionerName',
      )
      .addSelect('practitioner.honorific', 'practitionerHonorific')
      .addSelect(
        '(SELECT COUNT(*) FROM public.clinical_entry_attachments att WHERE att.clinical_entry_id = ce.id)',
        'attachmentCount',
      )
      .where('ce.patientId = :patientId', { patientId })
      .andWhere(
        new Brackets((visible) =>
          visible.where("ce.status = 'firmada'").orWhere(
            new Brackets((draft) => {
              draft.where("ce.status = 'borrador'");
              if (viewer.role !== 'admin') {
                draft.andWhere(
                  '(ce.authorUserId = :viewerId OR ce.practitionerUserId = :viewerId)',
                  { viewerId: viewer.userId },
                );
              }
            }),
          ),
        ),
      )
      .orderBy('ce.visitDate', 'DESC')
      .addOrderBy('ce.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const { entities, raw } = await qb.getRawAndEntities();
    const data = entities.map((entry, i) => ({
      ...redactClinicalContentFor(entry, viewer),
      authorName: (raw[i] as { authorName: string | null }).authorName,
      authorHonorific: (raw[i] as { authorHonorific: Honorific | null })
        .authorHonorific,
      practitionerName: (raw[i] as { practitionerName: string | null })
        .practitionerName,
      practitionerHonorific: (
        raw[i] as { practitionerHonorific: Honorific | null }
      ).practitionerHonorific,
      attachmentCount: Number(
        (raw[i] as { attachmentCount: string | number }).attachmentCount,
      ),
    }));
    const total = await qb.getCount();
    return { data, total, page, pageSize };
  }

  // Backs the ficha PDF export — every consulta goes in that table, not
  // just one page's worth, so this skips ListClinicalEntriesQueryDto's
  // pageSize cap entirely rather than calling findAllForPatient with an
  // artificially large page size.
  async findAllForPatientUnpaged(patientId: string): Promise<ClinicalEntry[]> {
    await this.patients.findOne(patientId);
    // Solo las firmadas: un borrador no es historia clínica y no sale en el PDF.
    return this.repo.find({
      where: { patientId, status: 'firmada' },
      order: { visitDate: 'DESC', createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<ClinicalEntry> {
    const entry = await this.repo.findOne({ where: { id } });
    if (!entry) {
      throw new NotFoundException('Consulta no encontrada');
    }
    return entry;
  }

  // Lectura para el usuario que consulta (GET /clinical-entries/:id): un
  // borrador solo lo ve su autor o un administrador. Para cualquier otro, 404 — igual que si no existiera. Incluye el doctor
  // (authorName/authorHonorific) igual que el listado, también si el usuario
  // está desactivado, para mostrarlo en la página de la consulta.
  async findOneVisibleTo(
    id: string,
    viewer: { userId: string; role: string },
  ): Promise<
    ClinicalEntry & {
      authorName: string | null;
      authorHonorific: Honorific | null;
      practitionerName: string | null;
      practitionerHonorific: Honorific | null;
    }
  > {
    const entry = await this.findOne(id);
    if (entry.status === 'borrador') {
      if (!canSeeDraft(entry, viewer)) {
        throw new NotFoundException('Consulta no encontrada');
      }
    }
    const users = this.tenancyContext.manager.getRepository(User);
    const [author, practitioner] = await Promise.all([
      users.findOne({ where: { id: entry.authorUserId } }),
      entry.practitionerUserId
        ? users.findOne({ where: { id: entry.practitionerUserId } })
        : Promise.resolve(null),
    ]);
    const fullName = (user: User | null) =>
      user
        ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || null
        : null;
    return {
      ...redactClinicalContentFor(entry, viewer),
      authorName: fullName(author),
      authorHonorific: author?.honorific ?? null,
      practitionerName: fullName(practitioner),
      practitionerHonorific: practitioner?.honorific ?? null,
    };
  }

  private assertSigned(entry: ClinicalEntry): void {
    if (entry.status === 'borrador') {
      throw new ConflictException(
        'Es un borrador: se edita y se firma desde el propio borrador, y se descarta con "Descartar borrador".',
      );
    }
  }

  // admin/profesional only (see controller) — lets a typo or a missed
  // field get fixed in place instead of only ever adding a new entry.
  // Same sanitization as create() for the rich-text fields.
  async update(
    id: string,
    dto: UpdateClinicalEntryDto,
    editor: {
      userId: string;
      role: string;
      firstName: string;
      lastName: string;
    },
  ): Promise<ClinicalEntry> {
    const entry = await this.findOne(id);
    this.assertSigned(entry);
    assertCanEditSigned(entry, editor);
    const before = snapshotForRevision(entry);
    if (dto.visitDate !== undefined)
      entry.visitDate = toVisitDate(dto.visitDate);
    if (dto.chiefComplaint !== undefined)
      entry.chiefComplaint = sanitizeRichText(dto.chiefComplaint);
    if (dto.examinationFindings !== undefined)
      entry.examinationFindings = dto.examinationFindings
        ? sanitizeRichText(dto.examinationFindings)
        : null;
    if (dto.diagnosis !== undefined) entry.diagnosis = dto.diagnosis || null;
    if (dto.treatment !== undefined)
      entry.treatment = dto.treatment ? sanitizeRichText(dto.treatment) : null;
    if (dto.followUpNotes !== undefined)
      entry.followUpNotes = dto.followUpNotes || null;
    if (dto.evolution !== undefined)
      entry.evolution = dto.evolution ? sanitizeRichText(dto.evolution) : null;
    if (dto.report !== undefined)
      entry.report = dto.report ? sanitizeRichText(dto.report) : null;
    if (dto.referringDoctor !== undefined)
      entry.referringDoctor = dto.referringDoctor || null;

    // Historial de cambios: quién, cuándo y qué campos cambiaron. Guardar sin
    // cambios reales no deja entrada.
    const after = snapshotForRevision(entry);
    const changes: ClinicalEntryChanges = {};
    for (const field of Object.keys(after)) {
      if (before[field] !== after[field]) {
        changes[field] = { before: before[field], after: after[field] };
      }
    }
    const saved = await this.repo.save(entry);
    if (Object.keys(changes).length > 0) {
      await this.tenancyContext.manager
        .getRepository(ClinicalEntryRevision)
        .insert({
          tenantId: entry.tenantId,
          clinicalEntryId: entry.id,
          editedByUserId: editor.userId,
          editedByName:
            `${editor.firstName} ${editor.lastName}`.trim() || 'Desconocido',
          changes,
        });
    }
    return saved;
  }

  // Historial de cambios de una consulta, del más reciente al más antiguo.
  async findRevisions(id: string): Promise<ClinicalEntryRevision[]> {
    await this.findOne(id);
    return this.tenancyContext.manager
      .getRepository(ClinicalEntryRevision)
      .find({
        where: { clinicalEntryId: id },
        order: { createdAt: 'DESC' },
      });
  }

  // Admin-only override of the append-only rule (see entity comment) — a
  // mistaken entry (paciente equivocado, dato de prueba, duplicado de una
  // importación) needs a way out. Soft delete: the row stays, so a PDF or
  // an old link to it never 500s, it just stops showing up anywhere
  // findOne()/findAllForPatient() etc. are used.
  async softDelete(id: string): Promise<void> {
    this.assertSigned(await this.findOne(id));
    await this.repo.softDelete(id);
  }
}

// A signed consulta stays attributed to its author and its responsible
// profesional, so only one of them or a clinic admin may change it. Otherwise
// another doctor could rewrite it while it still reads as theirs.
export function assertCanEditSigned(
  entry: ClinicalEntry,
  editor: { userId: string; role: string },
): void {
  if (
    editor.role !== 'admin' &&
    entry.authorUserId !== editor.userId &&
    entry.practitionerUserId !== editor.userId
  ) {
    throw new ForbiddenException(
      'Solo quien escribió la consulta, su profesional responsable o un administrador pueden modificarla',
    );
  }
}

const REVISION_FIELDS = ['visitDate', ...CLINICAL_CONTENT_FIELDS] as const;

function snapshotForRevision(
  entry: ClinicalEntry,
): Record<string, string | null> {
  const snapshot: Record<string, string | null> = {};
  for (const field of REVISION_FIELDS) {
    const value = entry[field];
    snapshot[field] =
      value instanceof Date ? value.toISOString() : (value ?? null);
  }
  return snapshot;
}
