import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { QueryFailedError, SelectQueryBuilder } from 'typeorm';
import type { ClinicalEntryStatus } from '../clinical-entries/clinical-entry-draft.util';
import { ClinicalEntry } from '../clinical-entries/entities/clinical-entry.entity';
import { Tenant } from '../iam/entities/tenant.entity';
import { AppointmentType } from '../iam/entities/appointment-type.entity';
import { type Honorific, User } from '../iam/entities/user.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { isActivePractitioner } from '../iam/practitioner.util';
import { Patient } from '../patients/entities/patient.entity';
import { PaginatedResult, PatientsService } from '../patients/patients.service';
import { assertAppointmentType } from '../settings/appointment-types/appointment-types.service';
import {
  clinicLocalTime,
  findUnavailability,
  loadAvailability,
  type Unavailability,
} from '../settings/availability';
import { TenancyContext } from '../tenancy/tenancy-context';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';
import {
  Appointment,
  type AppointmentStatus,
  OPEN_APPOINTMENT_STATUSES,
} from './entities/appointment.entity';

const EXCLUSION_VIOLATION = '23P01';

// Sin «profesional» en el texto: la web coloca los errores por las palabras que
// llevan, y al editar sus propias citas un profesional no tiene ese campo.
const UNAVAILABLE_MESSAGES: Record<Unavailability, string> = {
  'clinic-hours':
    'La hora elegida está fuera del horario configurado de la clínica para ese día',
  'practitioner-hours': 'Quien atiende la cita no pasa consulta a esa hora',
  absence: 'Quien atiende la cita está ausente a esa hora',
  closure: 'La clínica está cerrada a esa hora',
};

export interface AppointmentNames {
  practitionerName: string | null;
  practitionerHonorific: Honorific | null;
  patientName: string | null;
  appointmentTypeName: string | null;
}

// La consulta que salió de la cita («Iniciar consulta»), para que el botón
// diga «Iniciar», «Seguir» o «Ver consulta»: 'borrador' mientras se escribe,
// 'firmada' al cerrarla y null si aún no hay. Recepción nunca ve borradores:
// a ella solo le llega una firmada.
export interface AppointmentConsultation {
  consultationStatus: ClinicalEntryStatus | null;
}

// Una cita que ya pasó y nadie cerró (ver findUnclosed).
export interface UnclosedAppointment extends AppointmentNames {
  id: string;
  scheduledAt: Date;
  durationMinutes: number;
  status: AppointmentStatus;
}

// Cuántas se listan en el aviso; el total se da aparte.
const UNCLOSED_LIMIT = 50;

// Solo avisa de las de los últimos días: las anteriores ya no se van a cerrar
// y taparían las que sí. La web lo dice en el texto del aviso.
const UNCLOSED_DAYS = 30;

// Una cita futura que se dio antes de cambiar un horario o de apuntar una
// ausencia, y que ya no se podría dar.
export interface AppointmentOutsideSchedule {
  id: string;
  scheduledAt: Date;
  durationMinutes: number;
  status: AppointmentStatus;
  patientName: string | null;
  // Para enseñar en la página de cada profesional solo las suyas.
  practitionerId: string | null;
  practitionerName: string | null;
  practitionerHonorific: Honorific | null;
  reason: Exclude<Unavailability, 'clinic-hours'>;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly patients: PatientsService,
  ) {}

  // appointments.practitioner_id is a plain FK to iam.users(id), which has
  // no RLS and isn't scoped by tenant (unlike patient_id's composite FK) —
  // so a practitionerId from the body has to be checked here, or an
  // admin/recepcion could attach a user from another clinic. Además tiene
  // que pasar consulta (ver passesConsultation): antes bastaba con ser de la
  // clínica, y por la API se podía dar una cita a recepción o a un
  // administrador sin agenda. Solo se comprueba al asignar o cambiar el
  // profesional: las citas antiguas no se tocan.
  private async assertPractitionerInTenant(
    practitionerId: string,
  ): Promise<void> {
    const ok = await isActivePractitioner(
      this.iam,
      this.tenancyContext.tenantId,
      practitionerId,
    );
    if (!ok) {
      throw new BadRequestException(
        'El profesional seleccionado no existe en esta clínica o no pasa consulta',
      );
    }
  }

  // iam.clinic_hours, iam.tenants e iam.users no tienen RLS: cada consulta
  // filtra por la clínica de la petición. Se leen por la conexión que la
  // petición ya retiene y no con @InjectRepository, que pediría otra.
  private get iam() {
    return this.tenancyContext.manager;
  }

  private get repo() {
    // No explicit WHERE tenant_id here on purpose: RLS is what must filter
    // this, not application code remembering to.
    return this.tenancyContext.manager.getRepository(Appointment);
  }

  // Rejects a time at which that person can't be booked: outside the clinic's
  // tramos or their own, or during an absence — the calendar's colors and
  // free hours already steer people away from these times, but nothing else
  // would stop a manually typed date/time from landing on one.
  // Si quien atiende no puede a esa hora, lanza el motivo. Con
  // `outOfHoursUrgent` lo deja pasar y devuelve si de verdad era fuera de
  // horario, para registrarla como urgencia.
  private async assertAvailable(
    practitionerId: string | null,
    scheduledAt: Date,
    durationMinutes: number,
    outOfHoursUrgent = false,
  ): Promise<boolean> {
    const availability = await loadAvailability(
      this.iam,
      this.tenancyContext.tenantId,
      // También las ya pasadas: se puede corregir la hora de una cita antigua.
      clinicLocalTime(scheduledAt).dateKey,
    );
    const reason = findUnavailability(
      availability,
      practitionerId,
      scheduledAt,
      durationMinutes,
    );
    if (reason && !outOfHoursUrgent) {
      const { dateKey } = clinicLocalTime(scheduledAt);
      const holiday =
        reason === 'closure' &&
        availability.absences.find(
          (a) =>
            a.holiday &&
            a.practitionerId === null &&
            a.startsOn <= dateKey &&
            dateKey <= a.endsOn,
        )?.holiday;
      throw new BadRequestException(
        holiday
          ? `Ese día es festivo (${holiday}) y la clínica está cerrada`
          : UNAVAILABLE_MESSAGES[reason],
      );
    }
    return reason !== null;
  }

  // Falls back to the clinic's own configured default (Configuración →
  // Citas) when the request doesn't specify a duration — see
  // TenantAppointmentDuration1735100000000. Looked up fresh rather than
  // cached: it's one cheap PK lookup, only ever hit when durationMinutes
  // is truly absent from the payload, and a stale cached value would
  // silently ignore an admin's just-saved change.
  private async defaultDurationMinutes(): Promise<number> {
    const tenant = await this.iam.findOneOrFail(Tenant, {
      where: { id: this.tenancyContext.tenantId },
    });
    return tenant.defaultAppointmentDurationMinutes;
  }

  async create(
    patientId: string,
    dto: CreateAppointmentDto,
    user: CurrentUserPayload,
    idempotencyKey?: string,
    bookingSource: 'manual' | 'whatsapp' = 'manual',
    whatsapp?: { visitTypeId?: string; reminderPhone?: string },
  ): Promise<Appointment> {
    let keyHash: string | undefined;
    let requestHash: string | undefined;
    if (idempotencyKey !== undefined) {
      if (!/^[A-Za-z0-9._:-]{1,128}$/.test(idempotencyKey)) {
        throw new BadRequestException('Clave de idempotencia no válida');
      }
      const hash = (value: string) =>
        createHash('sha256').update(value).digest('hex');
      keyHash = hash(idempotencyKey);
      requestHash = hash(
        JSON.stringify({
          patientId,
          userId: user.userId,
          scheduledAt: new Date(dto.scheduledAt).toISOString(),
          durationMinutes: dto.durationMinutes ?? null,
          practitionerId: dto.practitionerId ?? null,
          notes: dto.notes ?? null,
          ...(whatsapp ? { whatsapp } : {}),
          ...(dto.outOfHoursUrgent ? { outOfHoursUrgent: true } : {}),
          ...(dto.appointmentTypeId
            ? { appointmentTypeId: dto.appointmentTypeId }
            : {}),
        }),
      );
      // Serialize retries inside the tenant transaction, including concurrent
      // requests and soft-deleted appointments. The unique index is a backstop.
      await this.tenancyContext.manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`appointment:${this.tenancyContext.tenantId}:${keyHash}`],
      );
      const previous = await this.repo
        .createQueryBuilder('a')
        .withDeleted()
        .addSelect(['a.idempotencyKeyHash', 'a.idempotencyRequestHash'])
        .where('a.idempotencyKeyHash = :keyHash', { keyHash })
        .getOne();
      if (previous) {
        if (
          previous.idempotencyRequestHash !== requestHash ||
          previous.deletedAt
        ) {
          throw new ConflictException(
            'La clave de idempotencia ya se ha utilizado',
          );
        }
        delete (previous as Partial<Appointment>).idempotencyKeyHash;
        delete (previous as Partial<Appointment>).idempotencyRequestHash;
        return previous;
      }
    }
    // Existence check only — deliberately unrestricted by "own patients"
    // even for a profesional: booking someone's first appointment is
    // exactly the act that establishes that link, so requiring it upfront
    // would make it impossible to ever book a new patient. Also what makes
    // the FK on (patient_id, tenant_id) succeed below.
    await this.patients.findOne(patientId);

    // A profesional can only ever book themselves — any practitionerId sent
    // in the body is ignored, not just validated, so a crafted request can't
    // book on someone else's behalf. admin/recepcion must pick one
    // explicitly: this is also what makes the DB's no-double-booking
    // exclusion constraint actually fire (it's a no-op when
    // practitioner_id is NULL, which every appointment used to be).
    let practitionerId: string;
    if (user.role === 'profesional') {
      practitionerId = user.userId;
    } else {
      if (!dto.practitionerId) {
        throw new BadRequestException('Selecciona un profesional');
      }
      await this.assertPractitionerInTenant(dto.practitionerId);
      practitionerId = dto.practitionerId;
    }

    const scheduledAt = new Date(dto.scheduledAt);
    const durationMinutes =
      dto.durationMinutes ?? (await this.defaultDurationMinutes());
    // Una urgencia fuera de horario solo se da a mano, nunca por WhatsApp.
    const outOfHoursUrgent = await this.assertAvailable(
      practitionerId,
      scheduledAt,
      durationMinutes,
      bookingSource === 'manual' && dto.outOfHoursUrgent === true,
    );
    // El de WhatsApp ya viene comprobado con su profesional; aquí se vuelve a
    // mirar igual, venga de donde venga.
    const appointmentTypeId =
      dto.appointmentTypeId ?? whatsapp?.visitTypeId ?? null;
    if (appointmentTypeId) {
      await assertAppointmentType(
        this.tenancyContext.manager,
        this.tenancyContext.tenantId,
        appointmentTypeId,
        practitionerId,
      );
    }

    const appointment = this.repo.create({
      tenantId: this.tenancyContext.tenantId,
      patientId,
      practitionerId,
      scheduledAt,
      durationMinutes,
      status: 'scheduled',
      notes: dto.notes ?? null,
      bookingSource,
      outOfHoursUrgent,
      appointmentTypeId,
      idempotencyKeyHash: keyHash ?? null,
      idempotencyRequestHash: requestHash ?? null,
    });

    try {
      const saved = await this.repo.save(appointment);
      delete (saved as Partial<Appointment>).idempotencyKeyHash;
      delete (saved as Partial<Appointment>).idempotencyRequestHash;
      return saved;
    } catch (err) {
      throw this.mapWriteError(err);
    }
  }

  private withNames(
    qb: SelectQueryBuilder<Appointment>,
  ): SelectQueryBuilder<Appointment> {
    return (
      qb
        .leftJoin(
          User,
          'practitioner',
          'practitioner.id = a.practitionerId AND practitioner.tenantId = a.tenantId',
        )
        .addSelect(
          "NULLIF(TRIM(CONCAT(practitioner.firstName, ' ', practitioner.lastName)), '')",
          'practitionerName',
        )
        .addSelect('practitioner.honorific', 'practitionerHonorific')
        // patientName: same idea as practitionerName, so the agenda doesn't
        // need one GET /patients/:id per patient. A soft-deleted patient gives
        // null (GET /patients/:id answers 404 for them too).
        .leftJoin(
          Patient,
          'patient',
          'patient.id = a.patientId AND patient.tenantId = a.tenantId AND patient.deletedAt IS NULL',
        )
        .addSelect(
          "NULLIF(TRIM(CONCAT(patient.firstName, ' ', patient.lastName)), '')",
          'patientName',
        )
        .leftJoin(
          AppointmentType,
          'appointmentType',
          'appointmentType.id = a.appointmentTypeId AND appointmentType.tenantId = a.tenantId',
        )
        .addSelect('appointmentType.name', 'appointmentTypeName')
    );
  }

  // Ver AppointmentConsultation. Una cita tiene como mucho una consulta (índice
  // único en clinical_entries.appointment_id), así que no repite filas.
  private withConsultation(
    qb: SelectQueryBuilder<Appointment>,
    viewer: Pick<CurrentUserPayload, 'role'>,
  ): SelectQueryBuilder<Appointment> {
    return qb
      .leftJoin(
        ClinicalEntry,
        'consultation',
        'consultation.appointmentId = a.id AND consultation.tenantId = a.tenantId AND consultation.deletedAt IS NULL' +
          (viewer.role === 'recepcion'
            ? " AND consultation.status <> 'borrador'"
            : ''),
      )
      .addSelect('consultation.status', 'consultationStatus');
  }

  // practitionerName is joined in here (not resolved client-side from the
  // "bookable" practitioner picker list) specifically so a deactivated
  // profesional's name still shows up correctly on their past citas — GET
  // /users?bookable=true deliberately excludes deactivated users (see
  // UsersService.findAll), which is right for "who can I book a new
  // appointment with" but wrong for "who actually saw this patient before".
  async findAll(
    query: ListAppointmentsQueryDto,
    user: CurrentUserPayload,
  ): Promise<
    PaginatedResult<Appointment & AppointmentNames & AppointmentConsultation>
  > {
    const direction = query.order === 'desc' ? 'DESC' : 'ASC';
    const qb = this.withConsultation(
      this.withNames(this.repo.createQueryBuilder('a')),
      user,
    )
      // id as tiebreaker: without it, citas at the same time may repeat or
      // vanish between pages.
      .orderBy('a.scheduledAt', direction)
      .addOrderBy('a.id', direction);

    if (query.from) {
      qb.andWhere('a.scheduledAt >= :from', { from: query.from });
    }
    if (query.to) {
      qb.andWhere('a.scheduledAt <= :to', { to: query.to });
    }
    if (user.role === 'profesional') {
      // Forced, not just defaulted — a profesional can't widen this by
      // passing a different practitionerId in the query string.
      qb.andWhere('a.practitionerId = :practitionerId', {
        practitionerId: user.userId,
      });
    } else if (query.practitionerId) {
      qb.andWhere('a.practitionerId = :practitionerId', {
        practitionerId: query.practitionerId,
      });
    }
    if (query.patientId) {
      qb.andWhere('a.patientId = :patientId', { patientId: query.patientId });
    }

    qb.skip((query.page - 1) * query.pageSize).take(query.pageSize);

    const { entities, raw } = await qb.getRawAndEntities<
      AppointmentNames & AppointmentConsultation
    >();
    const data = entities.map((entry, i) => ({
      ...entry,
      practitionerName: raw[i].practitionerName,
      practitionerHonorific: raw[i].practitionerHonorific,
      patientName: raw[i].patientName,
      appointmentTypeName: raw[i].appointmentTypeName,
      consultationStatus: raw[i].consultationStatus ?? null,
    }));
    const total = await qb.getCount();
    return { data, total, page: query.page, pageSize: query.pageSize };
  }

  // Las que hay que recolocar: citas pendientes que ya no caben en el horario
  // propio de quien atiende o que coinciden con una ausencia. Las que solo
  // están fuera del horario de la clínica no salen: ya podía haberlas antes de
  // que existieran los horarios por profesional.
  async findOutsideSchedule(): Promise<AppointmentOutsideSchedule[]> {
    const availability = await loadAvailability(
      this.iam,
      this.tenancyContext.tenantId,
    );
    if (
      availability.practitionerDays.size === 0 &&
      availability.periods.length === 0 &&
      availability.absences.length === 0
    ) {
      return [];
    }
    const { entities, raw } = await this.withNames(
      this.repo.createQueryBuilder('a'),
    )
      .where('a.scheduledAt > now()')
      .andWhere('a.status IN (:...statuses)', {
        statuses: ['scheduled', 'confirmed'],
      })
      // Una urgencia ya se dio fuera de horario a propósito.
      .andWhere('a.outOfHoursUrgent = false')
      .orderBy('a.scheduledAt', 'ASC')
      .addOrderBy('a.id', 'ASC')
      .getRawAndEntities<AppointmentNames>();
    return entities.flatMap((appointment, i) => {
      const reason = findUnavailability(
        availability,
        appointment.practitionerId,
        appointment.scheduledAt,
        appointment.durationMinutes,
      );
      if (reason === null || reason === 'clinic-hours') return [];
      return [
        {
          id: appointment.id,
          scheduledAt: appointment.scheduledAt,
          durationMinutes: appointment.durationMinutes,
          status: appointment.status,
          patientName: raw[i].patientName,
          appointmentTypeName: raw[i].appointmentTypeName,
          practitionerId: appointment.practitionerId,
          practitionerName: raw[i].practitionerName,
          practitionerHonorific: raw[i].practitionerHonorific,
          reason,
        },
      ];
    });
  }

  // «Citas sin cerrar»: ya terminaron y siguen pendientes o con el paciente
  // en la clínica, sin completar ni marcar como no presentadas. Solo las de
  // los últimos UNCLOSED_DAYS días, las más recientes primero; `total` cuenta
  // todas esas. Un profesional, solo las suyas.
  async findUnclosed(
    user: CurrentUserPayload,
    onlyPractitionerId?: string,
  ): Promise<{
    total: number;
    data: UnclosedAppointment[];
  }> {
    // Un profesional solo ve las suyas, pida lo que pida.
    const practitionerId =
      user.role === 'profesional' ? user.userId : onlyPractitionerId;
    const qb = this.withNames(this.repo.createQueryBuilder('a'))
      .where(
        'a.scheduledAt + make_interval(mins => a.durationMinutes) <= now()',
      )
      .andWhere('a.scheduledAt >= now() - make_interval(days => :days)', {
        days: UNCLOSED_DAYS,
      })
      .andWhere('a.status IN (:...statuses)', {
        statuses: OPEN_APPOINTMENT_STATUSES,
      });
    if (practitionerId) {
      qb.andWhere('a.practitionerId = :practitionerId', { practitionerId });
    }
    const total = await qb.getCount();
    const { entities, raw } = await qb
      .orderBy('a.scheduledAt', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .limit(UNCLOSED_LIMIT)
      .getRawAndEntities<AppointmentNames>();
    return {
      total,
      data: entities.map((appointment, i) => ({
        id: appointment.id,
        scheduledAt: appointment.scheduledAt,
        durationMinutes: appointment.durationMinutes,
        status: appointment.status,
        patientName: raw[i].patientName,
        appointmentTypeName: raw[i].appointmentTypeName,
        practitionerName: raw[i].practitionerName,
        practitionerHonorific: raw[i].practitionerHonorific,
      })),
    };
  }

  async findOne(id: string): Promise<Appointment> {
    const appointment = await this.repo.findOne({ where: { id } });
    if (!appointment) {
      throw new NotFoundException('Cita no encontrada');
    }
    return appointment;
  }

  // El detalle de la cita (GET /appointments/:id): con el nombre de quien
  // atiende y del paciente, como en la lista, para que la pantalla no
  // dependa de la lista de profesionales (un profesional no la recibe).
  async findOneWithNames(
    id: string,
    viewer: Pick<CurrentUserPayload, 'role'>,
  ): Promise<Appointment & AppointmentNames & AppointmentConsultation> {
    const { entities, raw } = await this.withConsultation(
      this.withNames(this.repo.createQueryBuilder('a')),
      viewer,
    )
      .where('a.id = :id', { id })
      .getRawAndEntities<AppointmentNames & AppointmentConsultation>();
    if (entities.length === 0) {
      throw new NotFoundException('Cita no encontrada');
    }
    return {
      ...entities[0],
      practitionerName: raw[0].practitionerName,
      practitionerHonorific: raw[0].practitionerHonorific,
      patientName: raw[0].patientName,
      appointmentTypeName: raw[0].appointmentTypeName,
      consultationStatus: raw[0].consultationStatus ?? null,
    };
  }

  // Admin/recepcion only (see AppointmentsController) — distinct from
  // "Cancelada": that's the normal way to free a slot while keeping the
  // cita visible in history, this is for a row that shouldn't have
  // existed (duplicada, hueco de prueba). Soft delete, same as
  // Patient/ClinicalEntry: the row survives, it just stops showing up.
  async softDelete(id: string): Promise<void> {
    await this.findOne(id);
    await this.repo.softDelete(id);
  }

  async update(
    id: string,
    dto: UpdateAppointmentDto,
    user: CurrentUserPayload,
  ): Promise<Appointment> {
    const appointment = await this.findOne(id);

    if (
      user.role === 'profesional' &&
      appointment.practitionerId !== user.userId
    ) {
      throw new ForbiddenException('Solo puede modificar sus propias citas');
    }

    const before = { ...appointment };
    if (dto.scheduledAt !== undefined || dto.durationMinutes !== undefined) {
      const scheduledAt =
        dto.scheduledAt !== undefined
          ? new Date(dto.scheduledAt)
          : appointment.scheduledAt;
      const durationMinutes =
        dto.durationMinutes !== undefined
          ? dto.durationMinutes
          : appointment.durationMinutes;
      // El paciente confirmó la hora antigua: al moverla hay que volver a
      // confirmarla. Un status explícito distinto del actual manda sobre esto.
      if (
        appointment.status === 'confirmed' &&
        scheduledAt.getTime() !== appointment.scheduledAt.getTime() &&
        (dto.status === undefined || dto.status === appointment.status)
      ) {
        appointment.status = 'scheduled';
      }
      appointment.scheduledAt = scheduledAt;
      appointment.durationMinutes = durationMinutes;
    }
    if (dto.practitionerId !== undefined && user.role !== 'profesional') {
      // A profesional can't reassign their own appointment to someone
      // else — only admin/recepcion redistribute the agenda.
      if (dto.practitionerId !== appointment.practitionerId) {
        await this.assertPractitionerInTenant(dto.practitionerId);
      }
      appointment.practitionerId = dto.practitionerId;
    }
    if (dto.notes !== undefined) {
      appointment.notes = dto.notes;
    }
    if (dto.appointmentTypeId !== undefined) {
      appointment.appointmentTypeId = dto.appointmentTypeId;
    }
    // Uno que ya tenía puede haber salido del catálogo y se conserva; uno
    // nuevo tiene que estar en él. Los dos, atendidos por quien la lleva.
    if (
      appointment.appointmentTypeId &&
      (appointment.appointmentTypeId !== before.appointmentTypeId ||
        appointment.practitionerId !== before.practitionerId)
    ) {
      await assertAppointmentType(
        this.tenancyContext.manager,
        this.tenancyContext.tenantId,
        appointment.appointmentTypeId,
        appointment.practitionerId,
        {
          allowArchived:
            appointment.appointmentTypeId === before.appointmentTypeId,
        },
      );
    }
    if (dto.status !== undefined && dto.status !== before.status) {
      appointment.status = dto.status;
    }

    // Solo si cambia algo que decide si se puede dar: una cita que se quedó
    // fuera al cambiar un horario tiene que poder completarse, cancelarse o
    // llevar notas, aunque el formulario reenvíe su misma hora.
    const reactivated =
      before.status === 'cancelled' &&
      OPEN_APPOINTMENT_STATUSES.includes(appointment.status);
    if (
      reactivated ||
      appointment.scheduledAt.getTime() !== before.scheduledAt.getTime() ||
      appointment.durationMinutes !== before.durationMinutes ||
      appointment.practitionerId !== before.practitionerId
    ) {
      // Una urgencia sigue siéndolo al retocarla (o se pide al moverla); si
      // pasa a caer dentro del horario, deja de serlo.
      appointment.outOfHoursUrgent = await this.assertAvailable(
        appointment.practitionerId,
        appointment.scheduledAt,
        appointment.durationMinutes,
        dto.outOfHoursUrgent ?? before.outOfHoursUrgent,
      );
    }

    try {
      return await this.repo.save(appointment);
    } catch (err) {
      throw this.mapWriteError(err);
    }
  }

  private mapWriteError(err: unknown): Error {
    if (
      err instanceof QueryFailedError &&
      (err as { code?: string }).code === EXCLUSION_VIOLATION
    ) {
      return new ConflictException(
        'Ese profesional ya tiene una cita que se solapa con ese horario',
      );
    }
    return err instanceof Error ? err : new Error(String(err));
  }
}
