import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import {
  DataSource,
  EntityManager,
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
import { ScheduleAbsence } from '../iam/entities/schedule-absence.entity';
import { Tenant } from '../iam/entities/tenant.entity';
import { User } from '../iam/entities/user.entity';
import {
  appointmentDefaultsOf,
  applyAppointmentDefaults,
  type AppointmentDefaults,
} from './appointment-defaults';
import {
  clinicLocalTime,
  effectiveDays,
  loadAvailability,
  type Absence,
} from './availability';
import { CreateAbsenceDto } from './dto/create-absence.dto';
import { UpdateAppointmentDefaultsDto } from './dto/update-appointment-defaults.dto';
import { UpdateDeviceLockDto } from './dto/update-device-lock.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';
import { UpdateWhatsappSettingsDto } from './dto/update-whatsapp-settings.dto';
import { withTenantSharedLock } from '../tenancy/tenant-operation-lock';
import { defaultWhatsappFeatures } from './dto/whatsapp-features.dto';
import {
  assertNoOverlap,
  assertWithinClinic,
  DaySchedule,
  groupByWeekday,
  toHHMM,
  toRows,
} from './schedule.util';

export interface Schedule {
  days: DaySchedule[];
}

export interface PractitionerSchedule {
  practitionerId: string;
  days: DaySchedule[];
}

// Lo que necesita la Agenda para saber a qué horas se puede dar cita.
export interface AgendaSchedule extends Schedule {
  // Solo quien tiene horario propio, ya recortado al de la clínica.
  practitioners: PractitionerSchedule[];
  // Las que no han terminado, sin el motivo.
  absences: Absence[];
}

export interface AbsenceDetail extends Absence {
  id: string;
  reason: string | null;
}

// Lo que se edita en Configuración: los horarios propios tal como se
// guardaron y las ausencias con su motivo.
export interface PractitionerSchedules {
  practitioners: PractitionerSchedule[];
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

export interface ClinicProfile {
  name: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  logo: string | null;
}

// logo: undefined leaves the stored logo untouched (no new file was
// uploaded), null clears it (the "Quitar logo" action), a string replaces
// it with that data: URI — see UpdateClinicProfile's own comment on Tenant.
export interface UpdateClinicProfileInput {
  name: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  logo?: string | null;
}

// admin's own clinic only — tenantId always comes from the caller's JWT
// (@CurrentUser), never from the body, so admin can't reach another
// clinic's schedule by guessing an id. iam.clinic_hours/iam.tenants carry
// no RLS (same as iam.users), so this is a direct repo access, no
// TenancyContext.
@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenants: Repository<Tenant>,
    private readonly dataSource: DataSource,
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
    return {
      ...settings,
      features: { ...defaultWhatsappFeatures, ...settings.features },
    };
  }

  async updateWhatsappSettings(
    tenantId: string,
    dto: UpdateWhatsappSettingsDto,
  ) {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await this.findTenant(tenantId, manager);
      const rows = await manager.query(
        `SELECT id FROM iam.users WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND active = true AND (role = 'profesional' OR (role = 'admin' AND staff_function = 'profesional'))`,
        [tenantId, dto.practitionerIds],
      );
      if (rows.length !== dto.practitionerIds.length)
        throw new BadRequestException(
          'Selecciona profesionales activos de esta clínica',
        );
      if (dto.features) {
        const { hours, visitTypes } = dto.features;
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
          visitTypes.some((type) =>
            type.practitionerIds.some(
              (id) => !dto.practitionerIds.includes(id),
            ),
          )
        )
          throw new BadRequestException(
            'Cada tipo de cita debe usar profesionales habilitados para WhatsApp',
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
  ): Promise<AgendaSchedule> {
    const availability = await loadAvailability(this.tenants.manager, tenantId);
    if (user.role === 'profesional') {
      return {
        days: effectiveDays(availability, user.userId),
        practitioners: [],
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
      absences: availability.absences,
    };
  }

  async getPractitionerSchedules(
    tenantId: string,
    manager = this.tenants.manager,
  ): Promise<PractitionerSchedules> {
    const { practitionerDays } = await loadAvailability(manager, tenantId);
    const absences = await manager.find(ScheduleAbsence, {
      where: {
        tenantId,
        endsOn: MoreThanOrEqual(clinicLocalTime(new Date()).dateKey),
      },
      order: { startsOn: 'ASC', startTime: 'ASC' },
    });
    return {
      practitioners: [...practitionerDays].map(([practitionerId, days]) => ({
        practitionerId,
        days,
      })),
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
        await transaction.delete(PractitionerHour, {
          tenantId,
          userId: practitionerId,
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

  // Vuelve a seguir el horario de la clínica.
  async resetPractitionerSchedule(
    tenantId: string,
    practitionerId: string,
  ): Promise<PractitionerSchedules> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await manager.delete(PractitionerHour, {
        tenantId,
        userId: practitionerId,
      });
      return this.getPractitionerSchedules(tenantId, manager);
    });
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
    const exists = await manager.exists(User, {
      where: [
        { id: practitionerId, tenantId, active: true, role: 'profesional' },
        {
          id: practitionerId,
          tenantId,
          active: true,
          role: 'admin',
          staffFunction: 'profesional',
        },
      ],
    });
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
    return {
      name: tenant.name,
      tagline: tenant.tagline,
      address: tenant.address,
      phone: tenant.phone,
      logo: tenant.logo,
    };
  }

  async updateClinicProfile(
    tenantId: string,
    input: UpdateClinicProfileInput,
  ): Promise<ClinicProfile> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const tenant = await this.findTenant(tenantId, manager);
      tenant.name = input.name;
      tenant.tagline = input.tagline;
      tenant.address = input.address;
      tenant.phone = input.phone;
      if (input.logo !== undefined) {
        tenant.logo = input.logo;
      }
      await manager.save(tenant);
      return {
        name: tenant.name,
        tagline: tenant.tagline,
        address: tenant.address,
        phone: tenant.phone,
        logo: tenant.logo,
      };
    });
  }
}
