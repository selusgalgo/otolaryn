import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { In, QueryFailedError } from 'typeorm';
import {
  Appointment,
  type AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import { AttachmentStorage } from '../attachments/attachment-storage.service';
import { isActivePractitioner } from '../iam/practitioner.util';
import { User } from '../iam/entities/user.entity';
import { PatientsService } from '../patients/patients.service';
import { clinicLocalTime } from '../settings/availability';
import {
  plainTextToRichText,
  sanitizeRichText,
} from '../shared/rich-text.util';
import { TenancyContext } from '../tenancy/tenancy-context';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { toVisitDate } from './clinical-entries.service';
import { canSeeDraft, canWriteDraft } from './clinical-entry-draft.util';
import { ClinicalEntryAttachmentsService } from './clinical-entry-attachments.service';
import { ClinicalEntryPractitionerService } from './clinical-entry-practitioner.service';
import { ClinicalEntrySigningService } from './clinical-entry-signing.service';
import { CreateClinicalEntryDto } from './dto/create-clinical-entry.dto';
import { SaveClinicalEntryDraftDto } from './dto/save-clinical-entry-draft.dto';
import { ClinicalEntry } from './entities/clinical-entry.entity';
import { ClinicalEntryReassignment } from './entities/clinical-entry-reassignment.entity';

interface Viewer {
  userId: string;
  role: string;
}

type Writer = Pick<CurrentUserPayload, 'userId' | 'role' | 'staffFunction'>;
type Admin = Pick<CurrentUserPayload, 'userId' | 'firstName' | 'lastName'>;

const UNIQUE_VIOLATION = '23505';

// Las que «Iniciar consulta» pasa a «En consulta»: pendientes o con el
// paciente ya en la clínica.
const BEFORE_CONSULTATION: AppointmentStatus[] = [
  'scheduled',
  'confirmed',
  'arrived',
];

// Borradores de consulta. Visibles para quien lo escribe, su profesional
// responsable y los administradores; los dos primeros lo continúan, solo el
// responsable lo firma (ClinicalEntrySigningService) y cualquiera de los tres
// lo descarta. El responsable puede faltar mientras se escribe, pero se exige
// al firmar. Lo elige quien escribe el borrador, y puede cambiarlo mientras
// lo escribe (como en el alta); el responsable, si es otra persona, no. Fuera
// de eso solo lo cambia un administrador (reassign), con motivo, y queda
// registrado. Un borrador con contenido no caduca: sigue aquí hasta que
// se firma o se descarta (solo los vacíos y sin tocar los borra
// ClinicalEntryDraftsPurgeService). Una consulta cerrada ya no se edita: los
// cambios van en adendas.
@Injectable()
export class ClinicalEntryDraftsService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly patients: PatientsService,
    private readonly attachments: ClinicalEntryAttachmentsService,
    private readonly storage: AttachmentStorage,
    private readonly practitioners: ClinicalEntryPractitionerService,
    private readonly signing: ClinicalEntrySigningService,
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
    await this.applyChosenPractitioner(entry, dto.practitionerId, user);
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
    this.signing.assertSignerPassesConsultation(user);
    await this.applyChosenPractitioner(entry, dto.practitionerId, user);
    this.applyFields(entry, dto, true);
    entry.practitionerUserId = await this.practitioners.resolve(
      entry.patientId,
      entry.visitDate,
      user,
      entry.practitionerUserId,
    );
    await this.signing.sign(entry, user);
    return this.repo.save(entry);
  }

  // «Iniciar consulta» desde una cita: abre la consulta que ya tenga esa cita
  // (su borrador, o la firmada) o empieza un borrador nuevo con el profesional
  // de la cita y el motivo sacado de sus notas. Si la consulta sigue abierta,
  // la cita pasa a «En consulta» (ver markInConsultation).
  async startFromAppointment(
    appointmentId: string,
    user: Writer,
  ): Promise<ClinicalEntry> {
    const appointment = await this.tenancyContext.manager
      .getRepository(Appointment)
      .findOne({ where: { id: appointmentId } });
    if (!appointment) throw new NotFoundException('Cita no encontrada');

    const existing = await this.repo.findOne({ where: { appointmentId } });
    if (existing) {
      if (existing.status === 'borrador' && !canSeeDraft(existing, user)) {
        throw new ForbiddenException(
          'Esta cita ya tiene una consulta en curso de otro profesional',
        );
      }
      if (existing.status === 'borrador') {
        await this.markInConsultation(appointment, user);
      }
      return existing;
    }
    if (
      appointment.status === 'cancelled' ||
      appointment.status === 'no_show'
    ) {
      throw new ConflictException(
        'No se puede iniciar la consulta de una cita cancelada o no presentada',
      );
    }

    const fromAppointment =
      appointment.practitionerId &&
      (await isActivePractitioner(
        this.tenancyContext.manager,
        this.tenancyContext.tenantId,
        appointment.practitionerId,
      ))
        ? appointment.practitionerId
        : null;
    const practitionerUserId =
      fromAppointment ??
      (
        await this.practitioners.suggest(
          appointment.patientId,
          new Date(),
          user,
        )
      ).practitionerId;
    const notes = appointment.notes?.trim();

    const entry = this.repo.create({
      tenantId: this.tenancyContext.tenantId,
      patientId: appointment.patientId,
      appointmentId,
      authorUserId: user.userId,
      practitionerUserId,
      status: 'borrador',
      draftUpdatedAt: new Date(),
      chiefComplaint: notes ? plainTextToRichText(notes) : '',
      visitDate: new Date(),
    });
    try {
      const saved = await this.repo.save(entry);
      await this.markInConsultation(appointment, user);
      return saved;
    } catch (err) {
      // Dos clics a la vez: la otra petición ya la creó.
      if (
        err instanceof QueryFailedError &&
        (err.driverError as { code?: string } | undefined)?.code ===
          UNIQUE_VIOLATION
      ) {
        throw new ConflictException(
          'Esta cita ya tiene una consulta: vuelve a pulsar «Iniciar consulta»',
        );
      }
      throw err;
    }
  }

  // Lo mismo que pulsar «En consulta» en la cita, para que recepción vea que
  // el paciente está dentro sin que nadie tenga que acordarse. Solo una cita
  // de hoy o de antes, que siga pendiente o con el paciente en la clínica:
  // una de otro día no se toca (aún le toca su recordatorio de WhatsApp). Y
  // con la regla de PATCH /appointments/:id: un profesional solo cambia sus
  // propias citas.
  private async markInConsultation(
    appointment: Appointment,
    user: Writer,
  ): Promise<void> {
    if (
      user.role === 'profesional' &&
      appointment.practitionerId !== user.userId
    ) {
      return;
    }
    if (
      clinicLocalTime(appointment.scheduledAt).dateKey >
      clinicLocalTime(new Date()).dateKey
    ) {
      return;
    }
    await this.tenancyContext.manager
      .getRepository(Appointment)
      .update(
        { id: appointment.id, status: In(BEFORE_CONSULTATION) },
        { status: 'in_consultation' },
      );
  }

  // Un administrador cambia el profesional responsable de una consulta sin
  // firmar. Queda registrado quién, cuándo y por qué; firma el nuevo.
  async reassign(
    id: string,
    admin: Admin,
    practitionerId: string,
    reason: string,
  ): Promise<ClinicalEntry> {
    const entry = await this.repo.findOne({ where: { id } });
    if (!entry) throw new NotFoundException('Consulta no encontrada');
    if (entry.status !== 'borrador') {
      throw new ConflictException(
        'Una consulta firmada o anterior a la firma no se reasigna',
      );
    }
    const motivo = reason.trim();
    if (!motivo) {
      throw new BadRequestException('Indica el motivo de la reasignación');
    }
    if (entry.practitionerUserId === practitionerId) {
      throw new BadRequestException(
        'Ese profesional ya es el responsable de la consulta',
      );
    }
    await this.practitioners.assertCanBeResponsible(practitionerId);
    await this.tenancyContext.manager
      .getRepository(ClinicalEntryReassignment)
      .insert({
        tenantId: entry.tenantId,
        clinicalEntryId: entry.id,
        fromPractitionerUserId: entry.practitionerUserId,
        toPractitionerUserId: practitionerId,
        byUserId: admin.userId,
        byName: `${admin.firstName} ${admin.lastName}`.trim() || 'Desconocido',
        reason: motivo,
      });
    entry.practitionerUserId = practitionerId;
    return this.repo.save(entry);
  }

  // Con los nombres de los profesionales (de antes y de después) para
  // mostrarlos tal cual; null si su usuario ya no existe. iam.users no tiene
  // RLS: se cruza también por tenant_id.
  async findReassignments(id: string): Promise<
    Array<
      ClinicalEntryReassignment & {
        fromPractitionerName: string | null;
        toPractitionerName: string | null;
      }
    >
  > {
    const { entities, raw } = await this.tenancyContext.manager
      .getRepository(ClinicalEntryReassignment)
      .createQueryBuilder('r')
      .leftJoin(
        User,
        'from_u',
        'from_u.id = r.fromPractitionerUserId AND from_u.tenantId = r.tenantId',
      )
      .addSelect(
        "NULLIF(TRIM(CONCAT(from_u.firstName, ' ', from_u.lastName)), '')",
        'fromPractitionerName',
      )
      .leftJoin(
        User,
        'to_u',
        'to_u.id = r.toPractitionerUserId AND to_u.tenantId = r.tenantId',
      )
      .addSelect(
        "NULLIF(TRIM(CONCAT(to_u.firstName, ' ', to_u.lastName)), '')",
        'toPractitionerName',
      )
      .where('r.clinicalEntryId = :id', { id })
      .orderBy('r.createdAt', 'ASC')
      .getRawAndEntities();
    return entities.map((r, i) => {
      const names = raw[i] as {
        fromPractitionerName: string | null;
        toPractitionerName: string | null;
      };
      return {
        ...r,
        fromPractitionerName: names.fromPractitionerName,
        toPractitionerName: names.toPractitionerName,
      };
    });
  }

  // Quien escribe elige el responsable mientras no lo hay. Una vez puesto,
  // cambiarlo es reasignar: solo un administrador, con motivo (reassign).
  private async applyChosenPractitioner(
    entry: ClinicalEntry,
    chosen: string | undefined,
    writer: Writer,
  ): Promise<void> {
    if (!chosen || chosen === entry.practitionerUserId) return;
    if (entry.practitionerUserId && entry.authorUserId !== writer.userId) {
      throw new ForbiddenException(
        'El profesional responsable lo elige quien escribe la consulta: para cambiarlo, un administrador puede reasignarla',
      );
    }
    // Reasignada, el responsable ya solo cambia con otra reasignación (que
    // queda registrada): si no, el autoguardado de una pestaña abierta desde
    // antes la desharía sin dejar rastro.
    const reassigned = await this.tenancyContext.manager
      .getRepository(ClinicalEntryReassignment)
      .exists({ where: { clinicalEntryId: entry.id } });
    if (reassigned) {
      throw new ForbiddenException(
        'Esta consulta se ha reasignado: recarga la página para ver su responsable actual. Para cambiarlo otra vez, reasígnala',
      );
    }
    await this.practitioners.assertCanBeResponsible(chosen);
    entry.practitionerUserId = chosen;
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
