import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { ClinicHour } from '../iam/entities/clinic-hour.entity';
import { Tenant } from '../iam/entities/tenant.entity';
import { type Honorific, User } from '../iam/entities/user.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { Patient } from '../patients/entities/patient.entity';
import { PaginatedResult, PatientsService } from '../patients/patients.service';
import { groupByWeekday } from '../settings/schedule.util';
import { TenancyContext } from '../tenancy/tenancy-context';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';
import { Appointment } from './entities/appointment.entity';

const EXCLUSION_VIOLATION = '23P01';

// The whole app is built for one clinic in Spain (Spanish UI, no
// per-tenant locale/timezone setting anywhere) — hardcoding this here
// mirrors that same assumption the frontend's calendar math already makes
// implicitly via the browser's own local clock. A serverless host commonly
// runs Node with TZ=UTC regardless of where the request came from, so
// Date#getHours()/getDay() can't be trusted here the way the frontend
// trusts them; Intl.DateTimeFormat with an explicit IANA zone sidesteps
// that (and handles the CET/CEST switch correctly, a fixed offset wouldn't).
const CLINIC_TIME_ZONE = 'Europe/Madrid';

// Same Monday=0..Sunday=6 convention as schedule.util's DaySchedule and the
// frontend's calendar grid.
const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

function weekdayAndMinutesInClinicTimeZone(date: Date): {
  weekday: number;
  minutes: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TIME_ZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    weekday: WEEKDAY_INDEX[get('weekday')],
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly patients: PatientsService,
    // iam.clinic_hours/iam.tenants carry no RLS (same as iam.users) — a
    // direct repo, not TenancyContext, same reasoning as SettingsService.
    @InjectRepository(ClinicHour)
    private readonly clinicHours: Repository<ClinicHour>,
    @InjectRepository(Tenant)
    private readonly tenants: Repository<Tenant>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  // appointments.practitioner_id is a plain FK to iam.users(id), which has
  // no RLS and isn't scoped by tenant (unlike patient_id's composite FK) —
  // so a practitionerId from the body has to be checked here, or an
  // admin/recepcion could attach a user from another clinic.
  private async assertPractitionerInTenant(
    practitionerId: string,
  ): Promise<void> {
    const exists = await this.users.exists({
      where: {
        id: practitionerId,
        tenantId: this.tenancyContext.tenantId,
        active: true,
      },
    });
    if (!exists) {
      throw new BadRequestException(
        'El profesional seleccionado no existe en esta clínica',
      );
    }
  }

  private get repo() {
    // No explicit WHERE tenant_id here on purpose: RLS is what must filter
    // this, not application code remembering to.
    return this.tenancyContext.manager.getRepository(Appointment);
  }

  // Rejects a time that falls outside the clinic's configured tramos for
  // that weekday (including a day with no tramos at all, i.e. closed) —
  // the calendar's colors/free-slot popover already steer people away from
  // these times, but nothing stopped a manually typed date/time from
  // landing outside them until now.
  private async assertWithinClinicHours(scheduledAt: Date): Promise<void> {
    const rows = await this.clinicHours.find({
      where: { tenantId: this.tenancyContext.tenantId },
    });
    const days = groupByWeekday(rows);
    const { weekday, minutes: startMinutes } =
      weekdayAndMinutesInClinicTimeZone(scheduledAt);

    // Solo la hora de inicio tiene que caer dentro del tramo — una cita
    // que empieza justo al cierre (p. ej. las 13:00 si la clínica cierra a
    // las 13:00) es válida aunque termine después, a petición de la
    // clínica.
    const day = days.find((d) => d.weekday === weekday);
    const fits = (day?.slots ?? []).some(
      (slot) =>
        startMinutes >= timeToMinutes(slot.startTime) &&
        startMinutes <= timeToMinutes(slot.endTime),
    );
    if (!fits) {
      throw new BadRequestException(
        'La hora elegida está fuera del horario configurado de la clínica para ese día',
      );
    }
  }

  // Falls back to the clinic's own configured default (Configuración →
  // Citas) when the request doesn't specify a duration — see
  // TenantAppointmentDuration1735100000000. Looked up fresh rather than
  // cached: it's one cheap PK lookup, only ever hit when durationMinutes
  // is truly absent from the payload, and a stale cached value would
  // silently ignore an admin's just-saved change.
  private async defaultDurationMinutes(): Promise<number> {
    const tenant = await this.tenants.findOneOrFail({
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
    await this.assertWithinClinicHours(scheduledAt);

    const appointment = this.repo.create({
      tenantId: this.tenancyContext.tenantId,
      patientId,
      practitionerId,
      scheduledAt,
      durationMinutes,
      status: 'scheduled',
      notes: dto.notes ?? null,
      bookingSource,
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
    PaginatedResult<
      Appointment & {
        practitionerName: string | null;
        practitionerHonorific: Honorific | null;
        patientName: string | null;
      }
    >
  > {
    const qb = this.repo
      .createQueryBuilder('a')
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
      // id as tiebreaker: without it, citas at the same time may repeat or
      // vanish between pages.
      .orderBy('a.scheduledAt', 'ASC')
      .addOrderBy('a.id', 'ASC');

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

    const { entities, raw } = await qb.getRawAndEntities();
    const data = entities.map((entry, i) => ({
      ...entry,
      practitionerName: (raw[i] as { practitionerName: string | null })
        .practitionerName,
      practitionerHonorific: (
        raw[i] as { practitionerHonorific: Honorific | null }
      ).practitionerHonorific,
      patientName: (raw[i] as { patientName: string | null }).patientName,
    }));
    const total = await qb.getCount();
    return { data, total, page: query.page, pageSize: query.pageSize };
  }

  async findOne(id: string): Promise<Appointment> {
    const appointment = await this.repo.findOne({ where: { id } });
    if (!appointment) {
      throw new NotFoundException('Cita no encontrada');
    }
    return appointment;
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

    const statusBeforeUpdate = appointment.status;
    if (dto.scheduledAt !== undefined || dto.durationMinutes !== undefined) {
      const scheduledAt =
        dto.scheduledAt !== undefined
          ? new Date(dto.scheduledAt)
          : appointment.scheduledAt;
      const durationMinutes =
        dto.durationMinutes !== undefined
          ? dto.durationMinutes
          : appointment.durationMinutes;
      await this.assertWithinClinicHours(scheduledAt);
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
    if (dto.status !== undefined && dto.status !== statusBeforeUpdate) {
      appointment.status = dto.status;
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
