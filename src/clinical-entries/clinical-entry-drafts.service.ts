import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttachmentStorage } from '../attachments/attachment-storage.service';
import { PatientsService } from '../patients/patients.service';
import { sanitizeRichText } from '../shared/rich-text.util';
import { TenancyContext } from '../tenancy/tenancy-context';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { toVisitDate } from './clinical-entries.service';
import { canSeeDraft, canWriteDraft } from './clinical-entry-draft.util';
import { ClinicalEntryAttachmentsService } from './clinical-entry-attachments.service';
import { ClinicalEntryPractitionerService } from './clinical-entry-practitioner.service';
import { CreateClinicalEntryDto } from './dto/create-clinical-entry.dto';
import { SaveClinicalEntryDraftDto } from './dto/save-clinical-entry-draft.dto';
import { ClinicalEntry } from './entities/clinical-entry.entity';

interface Viewer {
  userId: string;
  role: string;
}

type Writer = Pick<CurrentUserPayload, 'userId' | 'role' | 'staffFunction'>;

// Borradores de consulta (solo altas — editar una consulta ya firmada sigue
// siendo un PATCH directo, con el autoguardado local de la web). Visibles para
// quien lo escribe, su profesional responsable y los administradores; los dos
// primeros lo continúan y lo firman, y cualquiera de los tres lo descarta. El
// responsable puede faltar mientras se escribe, pero se exige al firmar (ver
// ClinicalEntryPractitionerService). Un borrador con contenido
// no caduca: sigue aquí hasta que se firma o se descarta (solo los vacíos y
// sin tocar los borra ClinicalEntryDraftsPurgeService).
@Injectable()
export class ClinicalEntryDraftsService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly patients: PatientsService,
    private readonly attachments: ClinicalEntryAttachmentsService,
    private readonly storage: AttachmentStorage,
    private readonly practitioners: ClinicalEntryPractitionerService,
  ) {}

  private get repo() {
    return this.tenancyContext.manager.getRepository(ClinicalEntry);
  }

  async create(
    patientId: string,
    author: Writer,
    dto: SaveClinicalEntryDraftDto,
  ) {
    // Lanza 404 si el paciente no existe o es de otra clínica (RLS lo oculta).
    await this.patients.findOne(patientId);

    let practitionerUserId: string | null;
    if (dto.practitionerId) {
      await this.practitioners.assertCanBeResponsible(dto.practitionerId);
      practitionerUserId = dto.practitionerId;
    } else {
      const visitDate = dto.visitDate ? toVisitDate(dto.visitDate) : new Date();
      practitionerUserId = (
        await this.practitioners.suggest(patientId, visitDate, author)
      ).practitionerId;
    }

    const entry = this.repo.create({
      tenantId: this.tenancyContext.tenantId,
      patientId,
      authorUserId: author.userId,
      practitionerUserId,
      status: 'borrador',
      draftUpdatedAt: new Date(),
      chiefComplaint: '',
      visitDate: new Date(),
    });
    this.applyFields(entry, dto, false);
    return this.repo.save(entry);
  }

  async update(id: string, user: Writer, dto: SaveClinicalEntryDraftDto) {
    const entry = await this.findLiveDraft(id);
    this.assertCanWrite(entry, user.userId);
    if (dto.practitionerId) {
      await this.practitioners.assertCanBeResponsible(dto.practitionerId);
      entry.practitionerUserId = dto.practitionerId;
    }
    this.applyFields(entry, dto, false);
    entry.draftUpdatedAt = new Date();
    return this.repo.save(entry);
  }

  // Convierte el borrador en una consulta firmada con los valores del
  // formulario. Aquí sí se exige el motivo de consulta (CreateClinicalEntryDto),
  // igual que al crear una consulta directamente.
  async finalize(id: string, user: Writer, dto: CreateClinicalEntryDto) {
    const entry = await this.findLiveDraft(id);
    this.assertCanWrite(entry, user.userId);
    this.applyFields(entry, dto, true);
    entry.practitionerUserId = await this.practitioners.resolve(
      entry.patientId,
      entry.visitDate,
      user,
      dto.practitionerId ?? entry.practitionerUserId,
    );
    entry.status = 'firmada';
    entry.draftUpdatedAt = null;
    return this.repo.save(entry);
  }

  async discard(id: string, viewer: Viewer): Promise<void> {
    const entry = await this.findLiveDraft(id);
    if (!canSeeDraft(entry, viewer)) {
      throw new ForbiddenException(
        'Solo quien lo escribe, su profesional responsable o un administrador pueden descartar este borrador',
      );
    }
    // Borrado real, no soft delete: un borrador no es historia clínica. Sus
    // adjuntos se van en cascada de la BD; los archivos de disco, después.
    const keys = await this.attachments.storageKeysFor([id]);
    await this.repo.delete(id);
    await this.storage.deleteMany(keys);
  }

  private async findLiveDraft(id: string): Promise<ClinicalEntry> {
    const entry = await this.repo.findOne({ where: { id } });
    if (!entry || entry.status !== 'borrador') {
      throw new NotFoundException('Borrador no encontrado');
    }
    return entry;
  }

  private assertCanWrite(entry: ClinicalEntry, userId: string): void {
    if (!canWriteDraft(entry, userId)) {
      throw new ForbiddenException(
        'Solo quien lo escribe o su profesional responsable pueden editar este borrador',
      );
    }
  }

  // replaceAll = true (firmar): lo que el formulario no envía queda vacío.
  // false (autoguardado): solo se tocan los campos presentes.
  private applyFields(
    entry: ClinicalEntry,
    dto: SaveClinicalEntryDraftDto,
    replaceAll: boolean,
  ): void {
    const rich = (value: string | undefined, current: string | null) =>
      value === undefined
        ? replaceAll
          ? null
          : current
        : value
          ? sanitizeRichText(value)
          : null;
    const plain = (value: string | undefined, current: string | null) =>
      value === undefined ? (replaceAll ? null : current) : value || null;

    if (dto.visitDate !== undefined)
      entry.visitDate = toVisitDate(dto.visitDate);
    if (dto.chiefComplaint !== undefined || replaceAll) {
      entry.chiefComplaint = sanitizeRichText(dto.chiefComplaint ?? '');
    }
    entry.examinationFindings = rich(
      dto.examinationFindings,
      entry.examinationFindings,
    );
    entry.diagnosis = plain(dto.diagnosis, entry.diagnosis);
    entry.treatment = rich(dto.treatment, entry.treatment);
    entry.followUpNotes = plain(dto.followUpNotes, entry.followUpNotes);
    entry.evolution = rich(dto.evolution, entry.evolution);
    entry.report = rich(dto.report, entry.report);
    entry.referringDoctor = plain(dto.referringDoctor, entry.referringDoctor);
  }
}
