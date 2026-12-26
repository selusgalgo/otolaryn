import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import {
  DataSource,
  EntityManager,
  IsNull,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import {
  resolveFields,
  type ConsultationField,
  type ConsultationTemplate,
} from '../clinical-entries/consultation-template';
import { ClinicHour } from '../iam/entities/clinic-hour.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { PractitionerHour } from '../iam/entities/practitioner-hour.entity';
import { PractitionerSchedulePeriod } from '../iam/entities/practitioner-schedule-period.entity';
import { User } from '../iam/entities/user.entity';
import { ScheduleAbsence } from '../iam/entities/schedule-absence.entity';
import { Tenant } from '../iam/entities/tenant.entity';
import {
  isActivePractitioner,
  passesConsultation,
  passesConsultationQb,
  passesConsultationSql,
} from '../iam/practitioner.util';
import {
  appointmentDefaultsOf,
  applyAppointmentDefaults,
  type AppointmentDefaults,
} from './appointment-defaults';
import {
  clinicLocalTime,
  clipToClinic,
  effectiveDays,
  loadAvailability,
  periodOn,
  type Absence,
  type Availability,
  type SchedulePeriod,
} from './availability';
import { SchedulePeriodDto } from './dto/schedule-period.dto';
import { CreateAbsenceDto } from './dto/create-absence.dto';
import { UpdateAppointmentDefaultsDto } from './dto/update-appointment-defaults.dto';
import { UpdateDeviceLockDto } from './dto/update-device-lock.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';
import { UpdateWhatsappSettingsDto } from './dto/update-whatsapp-settings.dto';
import { withTenantSharedLock } from '../tenancy/tenant-operation-lock';
import { defaultWhatsappFeatures } from './dto/whatsapp-features.dto';
import { confirmSetupStep } from './setup-assistant.util';
import { clinicContact } from './whatsapp-reception.util';
import {
  assertNoOverlap,
  assertWithinClinic,
  DaySchedule,
  groupByWeekday,
  type TimeSlot,
  toHHMM,
  toRows,
} from './schedule.util';
import {
  applyClinicProfile,
  toClinicProfile,
  type ClinicProfile,
  type UpdateClinicProfileInput,
} from './clinic-profile.util';

export interface Schedule {
  days: DaySchedule[];
}

export interface PractitionerSchedule {
  practitionerId: string;
  days: DaySchedule[];
}

// Un turno por fechas, sin su id: lo que necesita la Agenda.
export type AgendaSchedulePeriod = Omit<SchedulePeriod, 'id'>;

// Lo que necesita la Agenda para saber a qué horas se puede dar cita.
export interface AgendaSchedule extends Schedule {
  // Solo quien tiene horario propio, ya recortado al de la clínica.
  practitioners: PractitionerSchedule[];
  // Los turnos por fechas que no han terminado, también recortados. Esos
  // días mandan sobre `practitioners`.
  periods: AgendaSchedulePeriod[];
  // Las que no han terminado, sin el motivo.
  absences: Absence[];
}

// Un tramo de ausencia o de cierre en un día: sin horas, el día entero.
export interface RosterBlock {
  startTime: string | null;
  endTime: string | null;
}

export interface RosterPractitionerDay {
  date: string;
  // Cuándo pasa consulta ese día, ya recortado al horario de la clínica.
  slots: TimeSlot[];
  // Si ese día manda un turno por fechas.
  period: boolean;
  // Sus ausencias ese día, sin el motivo.
  absences: RosterBlock[];
}

// El cuadrante de un mes: qué días y horas pasa consulta cada profesional, sus
// ausencias y los festivos y cierres de la clínica. Sin motivos.
export interface Roster {
  month: string;
  days: {
    date: string;
    closures: (RosterBlock & { holiday: string | null })[];
  }[];
  practitioners: {
    practitionerId: string;
    firstName: string;
    lastName: string;
    honorific: string | null;
    days: RosterPractitionerDay[];
  }[];
}

export interface AbsenceDetail extends Absence {
  id: string;
  reason: string | null;
}

// Lo que se edita en Configuración: los horarios propios y los turnos por
// fechas tal como se guardaron y las ausencias con su motivo.
export interface PractitionerSchedules {
  practitioners: PractitionerSchedule[];
  periods: SchedulePeriod[];
  absences: AbsenceDetail[];
}

export interface DeviceLock {
  enabled: boolean;
  // Only ever true once a credential has actually been generated — the
  // raw secret itself is never readable back, by design (same as a
  // password): this just tells the admin UI whether "Generar" would be a
  // first credential or a replacement, and whether disabling without a
  // credential even matters.
  hasCredential: boolean;
}

export interface ConsultationTemplateSetting {
  template: ConsultationTemplate;
  // Campos efectivos de la clínica (los marcados, o los de su plantilla).
  fields: ConsultationField[];
}

export type {
  ClinicProfile,
  UpdateClinicProfileInput,
} from './clinic-profile.util';

// admin's own clinic only — tenantId always comes from the caller's JWT
// (@CurrentUser), never from the body, so admin can't reach another
// clinic's schedule by guessing an id. iam.clinic_hours/iam.tenants carry
// no RLS (same as iam.users), so this is a direct repo access, no
// TenancyContext.
const EXCLUSION_VIOLATION = '23P01';

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenants: Repository<Tenant>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async getWhatsappSettings(tenantId: string, manager = this.tenants.manager) {
    await this.findTenant(tenantId, manager);
    const rows = await manager.query(
      `SELECT platform_enabled AS "platformEnabled", clinic_enabled AS "clinicEnabled",
              ask_reason AS "askReason", horizon_days AS "horizonDays", lead_minutes AS "leadMinutes",
              practitioner_ids AS "practitionerIds", cancellation_enabled AS "cancellationEnabled",
              cancellation_notice_hours AS "cancellationNoticeHours", features
       FROM iam.whatsapp_booking_settings WHERE tenant_id = $1`,
      [tenantId],
    );
    const settings = rows[0] ?? {
      platformEnabled: false,
      clinicEnabled: false,
      askReason: true,
      horizonDays: 30,
      leadMinutes: 0,
      cancellationEnabled: true,
      cancellationNoticeHours: 0,
      practitionerIds: [],
    };
    // Lo que WhatsApp toma de la clínica si no se cambia expresamente.
    return {
      ...settings,
      features: { ...defaultWhatsappFeatures, ...settings.features },
      clinicContact: await clinicContact(manager, tenantId),
    };
  }

  async updateWhatsappSettings(
    tenantId: string,
    dto: UpdateWhatsappSettingsDto,
  ) {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await this.findTenant(tenantId, manager);
      const rows = await manager.query(
        `SELECT id FROM iam.users u WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND active = true AND ${passesConsultationSql('u')}`,
        [tenantId, dto.practitionerIds],
      );
      if (rows.length !== dto.practitionerIds.length)
        throw new BadRequestException(
          'Selecciona profesionales activos de esta clínica',
        );
      // Las reglas se pueden preparar antes de conectar, pero las reservas
      // solo se abren con la conexión activa. Quien ya las tenía abiertas
      // puede seguir guardando (y cerrarlas).
      if (
        dto.clinicEnabled &&
        !(await this.whatsappAlreadyEnabled(manager, tenantId)) &&
        !(await this.whatsappChannelReady(manager, tenantId))
      )
        throw new BadRequestException(
          'Conecta y activa el WhatsApp de la clínica antes de abrir las reservas',
        );
      if (dto.features) {
        const { hours } = dto.features;
        const ordered = [...hours].sort(
          (a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start),
        );
        if (
          ordered.some((range, index) => {
            const previous = ordered[index - 1];
            return (
              range.start >= range.end ||
              (previous?.weekday === range.weekday &&
                previous.end > range.start)
            );
          })
        )
          throw new BadRequestException(
            'Revisa las franjas de WhatsApp: el fin debe ser posterior al inicio y no pueden solaparse',
          );
        if (
          dto.features.receptionPhone &&
          !/^\+?[0-9][0-9 ()-]{5,39}$/.test(dto.features.receptionPhone)
        )
          throw new BadRequestException(
            'Indica un teléfono de recepción válido',
          );
        if (
          dto.features.reminderHours > 0 &&
          (!dto.features.reminderTemplateName?.trim() ||
            !dto.features.reminderTemplateLanguage?.trim())
        )
          throw new BadRequestException(
            'Indica la plantilla y el idioma de Meta para activar los recordatorios',
          );
      }
      await manager.query(
        `INSERT INTO iam.whatsapp_booking_settings AS current_settings
         (tenant_id, clinic_enabled, ask_reason, horizon_days, lead_minutes, practitioner_ids,
          cancellation_enabled, cancellation_notice_hours, features)
       VALUES ($1,$2,$3,$4,$5,$6::uuid[],COALESCE($7::boolean,true),COALESCE($8::integer,0),COALESCE($9::jsonb,'{}'))
       ON CONFLICT (tenant_id) DO UPDATE SET
         clinic_enabled = EXCLUDED.clinic_enabled, ask_reason = EXCLUDED.ask_reason,
         horizon_days = EXCLUDED.horizon_days, lead_minutes = EXCLUDED.lead_minutes,
         practitioner_ids = EXCLUDED.practitioner_ids,
         cancellation_enabled = COALESCE($7::boolean,current_settings.cancellation_enabled),
         cancellation_notice_hours = COALESCE($8::integer,current_settings.cancellation_notice_hours),
         features = COALESCE(current_settings.features,'{}'::jsonb) || COALESCE($9::jsonb,'{}'::jsonb)`,
        [
          tenantId,
          dto.clinicEnabled,
          dto.askReason,
          dto.horizonDays,
          dto.leadMinutes,
          dto.practitionerIds,
          dto.cancellationEnabled,
          dto.cancellationNoticeHours,
          dto.features ? JSON.stringify(dto.features) : null,
        ],
      );
      return this.getWhatsappSettings(tenantId, manager);
    });
  }

  private async whatsappAlreadyEnabled(
    manager: EntityManager,
    tenantId: string,
  ): Promise<boolean> {
    const [row] = await manager.query<{ enabled: boolean }[]>(
      'SELECT clinic_enabled AS enabled FROM iam.whatsapp_booking_settings WHERE tenant_id = $1',
      [tenantId],
    );
    return row?.enabled === true;
  }

  // Hay por dónde recibir los mensajes: su conexión de WhatsApp activa, o la
  // integración que la plataforma configura en el servidor para esa clínica.
  // La conexión vive en una tabla con RLS: se lee dentro de una transacción
  // con la clínica fijada, como en una petición normal.
  private async whatsappChannelReady(
    manager: EntityManager,
    tenantId: string,
  ): Promise<boolean> {
    const integration =
      this.config.get<string>('WHATSAPP_BOOKING_TENANT_ID')?.trim() ?? '';
    if (integration && integration.toLowerCase() === tenantId.toLowerCase())
      return true;
    return manager.transaction(async (transaction) => {
      await transaction.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenantId,
      ]);
      const [row] = await transaction.query<{ status: string }[]>(
        'SELECT status FROM public.whatsapp_tenant_connections WHERE tenant_id = $1',
        [tenantId],
      );
      return row?.status === 'ready';
    });
  }

  async updateWhatsappPlatform(tenantId: string, enabled: boolean) {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await this.findTenant(tenantId, manager);
      await manager.query(
        `INSERT INTO iam.whatsapp_booking_settings (tenant_id, platform_enabled) VALUES ($1, $2) ON CONFLICT (tenant_id) DO UPDATE SET platform_enabled = EXCLUDED.platform_enabled`,
        [tenantId, enabled],
      );
      return this.getWhatsappSettings(tenantId, manager);
    });
  }

  async getSchedule(
    tenantId: string,
    manager = this.tenants.manager,
  ): Promise<Schedule> {
    const rows = await manager.find(ClinicHour, { where: { tenantId } });
    return { days: groupByWeekday(rows) };
  }

  async updateSchedule(
    tenantId: string,
    dto: UpdateScheduleDto,
  ): Promise<Schedule> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      assertNoOverlap(dto.days);

      // Full replace, not a diff of adds/removes — simpler and correct for
      // a form that submits the whole week at once.
      await manager.transaction(async (transaction) => {
        await transaction.delete(ClinicHour, { tenantId });
        const rows = toRows(tenantId, dto.days);
        if (rows.length > 0) {
          await transaction.insert(ClinicHour, rows);
        }
        await confirmSetupStep(transaction, tenantId, 'hours');
      });

      return this.getSchedule(tenantId, manager);
    });
  }

  // Un profesional solo ve su propia agenda, así que recibe directamente su
  // horario y sus ausencias como si fueran los de la clínica, y nada de los
  // demás. El resto recibe los de todos.
  async getAgendaSchedule(
    tenantId: string,
    user: CurrentUserPayload,
    from?: string,
  ): Promise<AgendaSchedule> {
    // Nunca menos de lo que hace falta para dar cita: un día futuro no recorta.
    const today = clinicLocalTime(new Date()).dateKey;
    const availability = await loadAvailability(
      this.tenants.manager,
      tenantId,
      from && from < today ? from : today,
    );
    const periods = (practitionerId: string | null) =>
      availability.periods
        .filter(
          (p) => practitionerId === null || p.practitionerId === practitionerId,
        )
        .map(({ practitionerId: id, startsOn, endsOn, days }) => ({
          practitionerId: id,
          startsOn,
          endsOn,
          days: clipToClinic(availability.clinicDays, days),
        }));
    if (user.role === 'profesional') {
      return {
        days: effectiveDays(availability, user.userId),
        practitioners: [],
        periods: periods(user.userId),
        absences: availability.absences
          .filter(
            (a) =>
              a.practitionerId === null || a.practitionerId === user.userId,
          )
          .map((a) => ({ ...a, practitionerId: null })),
      };
    }
    return {
      days: availability.clinicDays,
      practitioners: [...availability.practitionerDays.keys()].map((id) => ({
        practitionerId: id,
        days: effectiveDays(availability, id),
      })),
      periods: periods(null),
      absences: availability.absences,
    };
  }

  async getPractitionerSchedules(
    tenantId: string,
    manager = this.tenants.manager,
  ): Promise<PractitionerSchedules> {
    const { practitionerDays, periods } = await loadAvailability(
      manager,
      tenantId,
    );
    // Los festivos tienen su propia lista (HolidaysService).
    const absences = await manager.find(ScheduleAbsence, {
      where: {
        tenantId,
        endsOn: MoreThanOrEqual(clinicLocalTime(new Date()).dateKey),
        holidayScope: IsNull(),
      },
      order: { startsOn: 'ASC', startTime: 'ASC' },
    });
    return {
      practitioners: [...practitionerDays].map(([practitionerId, days]) => ({
        practitionerId,
        days,
      })),
      periods,
      absences: absences.map((a) => ({
        id: a.id,
        practitionerId: a.userId,
        startsOn: a.startsOn,
        endsOn: a.endsOn,
        startTime: a.startTime && toHHMM(a.startTime),
        endTime: a.endTime && toHHMM(a.endTime),
        reason: a.reason,
      })),
    };
  }

  async updatePractitionerSchedule(
    tenantId: string,
    practitionerId: string,
    dto: UpdateScheduleDto,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await this.assertPractitioner(manager, tenantId, practitionerId);
      assertNoOverlap(dto.days);
      // Sin ningún tramo significaría «sigue el horario de la clínica», justo
      // lo contrario de lo que se ve en pantalla.
      if (dto.days.every((day) => day.slots.length === 0)) {
        throw new BadRequestException('Marca al menos un día de consulta');
      }
      const { days: clinicDays } = await this.getSchedule(tenantId, manager);
      assertWithinClinic(dto.days, clinicDays);

      await manager.transaction(async (transaction) => {
        // Solo el horario de siempre: los turnos por fechas se quedan.
        await transaction.delete(PractitionerHour, {
          tenantId,
          userId: practitionerId,
          periodId: IsNull(),
        });
        await transaction.insert(
          PractitionerHour,
          toRows(tenantId, dto.days).map((row) => ({
            ...row,
            userId: practitionerId,
          })),
        );
      });
      return this.getPractitionerSchedules(tenantId, manager);
    });
  }

  // Vuelve a seguir el horario de la clínica fuera de sus turnos por fechas.
  async resetPractitionerSchedule(
    tenantId: string,
    practitionerId: string,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await manager.delete(PractitionerHour, {
        tenantId,
        userId: practitionerId,
        periodId: IsNull(),
      });
      return this.getPractitionerSchedules(tenantId, manager);
    });
  }

  async createSchedulePeriod(
    tenantId: string,
    practitionerId: string,
    dto: SchedulePeriodDto,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await this.assertPractitioner(manager, tenantId, practitionerId);
      await this.assertPeriod(manager, tenantId, dto);
      await this.savePeriod(manager, tenantId, practitionerId, dto);
      return this.getPractitionerSchedules(tenantId, manager);
    });
  }

  async updateSchedulePeriod(
    tenantId: string,
    id: string,
    dto: SchedulePeriodDto,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const period = await manager.findOne(PractitionerSchedulePeriod, {
        where: { id, tenantId },
      });
      if (!period) throw new NotFoundException('Turno no encontrado');
      await this.assertPractitioner(manager, tenantId, period.userId);
      await this.assertPeriod(manager, tenantId, dto);
      await this.savePeriod(manager, tenantId, period.userId, dto, id);
      return this.getPractitionerSchedules(tenantId, manager);
    });
  }

  async deleteSchedulePeriod(
    tenantId: string,
    id: string,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      // Sus tramos se van con él (ON DELETE CASCADE).
      const { affected } = await manager.delete(PractitionerSchedulePeriod, {
        id,
        tenantId,
      });
      if (!affected) throw new NotFoundException('Turno no encontrado');
      return this.getPractitionerSchedules(tenantId, manager);
    });
  }

  // Las mismas reglas que el horario de siempre, más las de las fechas.
  private async assertPeriod(
    manager: EntityManager,
    tenantId: string,
    dto: SchedulePeriodDto,
  ): Promise<void> {
    if (dto.endsOn < dto.startsOn) {
      throw new BadRequestException(
        'El último día no puede ser anterior al primero',
      );
    }
    if (dto.endsOn < clinicLocalTime(new Date()).dateKey) {
      throw new BadRequestException('Esas fechas ya han pasado');
    }
    assertNoOverlap(dto.days);
    // Para no pasar consulta unos días ya están las ausencias.
    if (dto.days.every((day) => day.slots.length === 0)) {
      throw new BadRequestException('Marca al menos un día de consulta');
    }
    const { days: clinicDays } = await this.getSchedule(tenantId, manager);
    assertWithinClinic(dto.days, clinicDays);
  }

  // Crea el turno o, con `id`, lo sustituye. Si se solapa con otro suyo, lo
  // rechaza la restricción de la base de datos.
  private async savePeriod(
    manager: EntityManager,
    tenantId: string,
    practitionerId: string,
    dto: SchedulePeriodDto,
    id?: string,
  ): Promise<void> {
    try {
      await manager.transaction(async (transaction) => {
        let periodId = id;
        if (periodId) {
          await transaction.update(
            PractitionerSchedulePeriod,
            { id: periodId, tenantId },
            { startsOn: dto.startsOn, endsOn: dto.endsOn },
          );
          await transaction.delete(PractitionerHour, { tenantId, periodId });
        } else {
          const inserted = await transaction.insert(
            PractitionerSchedulePeriod,
            {
              tenantId,
              userId: practitionerId,
              startsOn: dto.startsOn,
              endsOn: dto.endsOn,
            },
          );
          periodId = (inserted.identifiers[0] as { id: string }).id;
        }
        await transaction.insert(
          PractitionerHour,
          toRows(tenantId, dto.days).map((row) => ({
            ...row,
            userId: practitionerId,
            periodId,
          })),
        );
      });
    } catch (err) {
      if ((err as { code?: string }).code === EXCLUSION_VIOLATION) {
        throw new BadRequestException(
          'Ya tiene otro turno por fechas que coincide con esos días',
        );
      }
      throw err;
    }
  }

  // El cuadrante de todos los que pasan consulta, para Administración y
  // Recepción.
  async getRoster(tenantId: string, month?: string): Promise<Roster> {
    const practitioners = await this.tenants.manager
      .getRepository(User)
      .createQueryBuilder('u')
      .select(['u.id', 'u.firstName', 'u.lastName', 'u.honorific'])
      .where('u.tenantId = :tenantId', { tenantId })
      .andWhere('u.active = true')
      .andWhere(passesConsultationQb('u'))
      .orderBy('u.firstName', 'ASC')
      .addOrderBy('u.lastName', 'ASC')
      .getMany();
    return this.buildRoster(tenantId, month, practitioners);
  }

  // El suyo, en «Mi cuenta». Solo para quien pasa consulta: el servidor lo
  // comprueba, no solo la web.
  async getMySchedule(
    tenantId: string,
    user: CurrentUserPayload,
    month?: string,
  ): Promise<Roster> {
    if (!passesConsultation(user)) {
      throw new ForbiddenException('Solo para quien pasa consulta');
    }
    return this.buildRoster(tenantId, month, [
      {
        id: user.userId,
        firstName: user.firstName,
        lastName: user.lastName,
        honorific: user.honorific,
      },
    ]);
  }

  private async buildRoster(
    tenantId: string,
    month: string | undefined,
    practitioners: Pick<User, 'id' | 'firstName' | 'lastName' | 'honorific'>[],
  ): Promise<Roster> {
    const key = month ?? clinicLocalTime(new Date()).dateKey.slice(0, 7);
    const [year, monthNumber] = key.split('-').map(Number);
    const total = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const dates = Array.from(
      { length: total },
      (_, i) => `${key}-${String(i + 1).padStart(2, '0')}`,
    );
    const availability = await loadAvailability(
      this.tenants.manager,
      tenantId,
      dates[0],
    );
    return {
      month: key,
      days: dates.map((date) => ({
        date,
        closures: blocksOn(availability, null, date).map((a) => ({
          startTime: a.startTime,
          endTime: a.endTime,
          holiday: a.holiday ?? null,
        })),
      })),
      practitioners: practitioners.map((p) => ({
        practitionerId: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        honorific: p.honorific ?? null,
        days: dates.map((date) => {
          const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
          return {
            date,
            slots:
              effectiveDays(availability, p.id, date).find(
                (day) => day.weekday === weekday,
              )?.slots ?? [],
            period: periodOn(availability, p.id, date) !== undefined,
            absences: blocksOn(availability, p.id, date).map((a) => ({
              startTime: a.startTime,
              endTime: a.endTime,
            })),
          };
        }),
      })),
    };
  }

  async createAbsence(
    tenantId: string,
    dto: CreateAbsenceDto,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      if (dto.endsOn < dto.startsOn) {
        throw new BadRequestException(
          'El último día no puede ser anterior al primero',
        );
      }
      if (dto.endsOn < clinicLocalTime(new Date()).dateKey) {
        throw new BadRequestException('Esas fechas ya han pasado');
      }
      if (!dto.startTime !== !dto.endTime) {
        throw new BadRequestException('Indica las dos horas de la ausencia');
      }
      if (dto.startTime && dto.endTime && dto.endTime <= dto.startTime) {
        throw new BadRequestException(
          'La hora de fin tiene que ser posterior a la de inicio',
        );
      }
      if (dto.practitionerId) {
        await this.assertPractitioner(manager, tenantId, dto.practitionerId);
      }
      await manager.insert(ScheduleAbsence, {
        tenantId,
        userId: dto.practitionerId ?? null,
        startsOn: dto.startsOn,
        endsOn: dto.endsOn,
        startTime: dto.startTime || null,
        endTime: dto.endTime || null,
        reason: dto.reason?.trim() || null,
      });
      return this.getPractitionerSchedules(tenantId, manager);
    });
  }

  async deleteAbsence(
    tenantId: string,
    id: string,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const { affected } = await manager.delete(ScheduleAbsence, {
        id,
        tenantId,
        holidayScope: IsNull(),
      });
      if (!affected) throw new NotFoundException('Ausencia no encontrada');
      return this.getPractitionerSchedules(tenantId, manager);
    });
  }

  // iam.users no tiene RLS: sin filtrar por clínica, un administrador podría
  // tocar el horario de alguien de otra. Los mismos que salen en la Agenda
  // (UsersService.findAll con bookable).
  private async assertPractitioner(
    manager: EntityManager,
    tenantId: string,
    practitionerId: string,
  ): Promise<void> {
    const exists = await isActivePractitioner(
      manager,
      tenantId,
      practitionerId,
    );
    if (!exists) {
      throw new NotFoundException(
        'El profesional seleccionado no existe en esta clínica',
      );
    }
  }

  private async findTenant(
    tenantId: string,
    manager = this.tenants.manager,
  ): Promise<Tenant> {
    const tenant = await manager.findOne(Tenant, { where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  async getConsultationTemplate(
    tenantId: string,
  ): Promise<ConsultationTemplateSetting> {
    const tenant = await this.findTenant(tenantId);
    return {
      template: tenant.consultationTemplate,
      fields: resolveFields(
        tenant.consultationTemplate,
        tenant.consultationFields,
      ),
    };
  }

  async getAppointmentDefaults(tenantId: string): Promise<AppointmentDefaults> {
    return appointmentDefaultsOf(await this.findTenant(tenantId));
  }

  async updateAppointmentDefaults(
    tenantId: string,
    dto: UpdateAppointmentDefaultsDto,
  ): Promise<AppointmentDefaults> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const tenant = await this.findTenant(tenantId, manager);
      applyAppointmentDefaults(tenant, dto);
      await manager.save(tenant);
      return appointmentDefaultsOf(tenant);
    });
  }

  async getDeviceLock(tenantId: string): Promise<DeviceLock> {
    const tenant = await this.findTenant(tenantId);
    return {
      enabled: tenant.deviceLockEnabled,
      hasCredential: tenant.deviceSecretHash !== null,
    };
  }

  async updateDeviceLock(
    tenantId: string,
    dto: UpdateDeviceLockDto,
  ): Promise<DeviceLock> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const tenant = await this.findTenant(tenantId, manager);
      tenant.deviceLockEnabled = dto.enabled;
      await manager.save(tenant);
      return {
        enabled: tenant.deviceLockEnabled,
        hasCredential: tenant.deviceSecretHash !== null,
      };
    });
  }

  // Returns the raw token exactly once — only the argon2 hash is persisted,
  // so this is the only moment the admin can see/copy the install link.
  // Replaces (not adds to) any previous credential: every device installed
  // from an earlier link stops working immediately, the same instant this
  // saves, via JwtStrategy's live re-check on the next request each makes.
  async generateDeviceCredential(
    tenantId: string,
  ): Promise<{ token: string } & DeviceLock> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const tenant = await this.findTenant(tenantId, manager);
      const token = randomBytes(32).toString('base64url');
      tenant.deviceSecretHash = await argon2.hash(token);
      await manager.save(tenant);
      return {
        token,
        enabled: tenant.deviceLockEnabled,
        hasCredential: true,
      };
    });
  }

  // Drops the stored credential without touching the enabled toggle — every
  // installed device stops working (enforceDeviceLock rejects everyone while
  // deviceSecretHash is null), and the admin can generate a fresh one later.
  async revokeDeviceCredential(tenantId: string): Promise<DeviceLock> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const tenant = await this.findTenant(tenantId, manager);
      tenant.deviceSecretHash = null;
      await manager.save(tenant);
      return { enabled: tenant.deviceLockEnabled, hasCredential: false };
    });
  }

  async getClinicProfile(tenantId: string): Promise<ClinicProfile> {
    const tenant = await this.findTenant(tenantId);
    return toClinicProfile(tenant);
  }

  async updateClinicProfile(
    tenantId: string,
    input: UpdateClinicProfileInput,
  ): Promise<ClinicProfile> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const tenant = await this.findTenant(tenantId, manager);
      applyClinicProfile(tenant, input);
      await manager.save(tenant);
      return toClinicProfile(tenant);
    });
  }
}

// Las ausencias de alguien (o, con null, los cierres de la clínica) que
// cubren ese día.
function blocksOn(
  availability: Availability,
  practitionerId: string | null,
  date: string,
): Absence[] {
  return availability.absences.filter(
    (a) =>
      a.practitionerId === practitionerId &&
      a.startsOn <= date &&
      date <= a.endsOn,
  );
}
