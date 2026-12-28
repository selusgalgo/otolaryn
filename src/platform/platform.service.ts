import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import {
  DataSource,
  EntityManager,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AntecedenteType } from '../antecedentes/entities/antecedente-type.entity';
import { defaultAntecedenteTypeRows } from '../antecedentes/default-antecedente-types';
import { ScheduleAbsence } from '../iam/entities/schedule-absence.entity';
import { nationalHolidayRows } from '../settings/holidays/holidays.service';
import { ClinicHour } from '../iam/entities/clinic-hour.entity';
import { Tenant } from '../iam/entities/tenant.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { User } from '../iam/entities/user.entity';
import { TwoFactorService } from '../iam/two-factor/two-factor.service';
import {
  appointmentDefaultsOf,
  applyAppointmentDefaults,
  type AppointmentDefaults,
} from '../settings/appointment-defaults';
import { UpdateAppointmentDefaultsDto } from '../settings/dto/update-appointment-defaults.dto';
import { UpdateScheduleDto } from '../settings/dto/update-schedule.dto';
import { confirmSetupStep } from '../settings/setup-assistant.util';
import {
  resolveFields,
  type ConsultationTemplate,
} from '../clinical-entries/consultation-template';
import type {
  ClinicProfile,
  ConsultationTemplateSetting,
  UpdateClinicProfileInput,
} from '../settings/settings.service';
import {
  applyClinicProfile,
  toClinicProfile,
} from '../settings/clinic-profile.util';
import {
  assertNoOverlap,
  DaySchedule,
  defaultScheduleRows,
  groupByWeekday,
  toRows,
} from '../settings/schedule.util';
import { CreateTenantDto } from './dto/create-tenant.dto';
import type { CreateUserDto } from '../users/dto/create-user.dto';
import type { ResetPasswordDto } from '../users/dto/reset-password.dto';
import type { UpdateUserDto } from '../users/dto/update-user.dto';
import type { SafeUser } from '../users/users.service';
import { withTenantSharedLock } from '../tenancy/tenant-operation-lock';

const UNIQUE_VIOLATION = '23505';

export interface TenantSchedule {
  tenantName: string;
  days: DaySchedule[];
}

export interface TenantAppointmentDefaults extends AppointmentDefaults {
  tenantName: string;
}

function stripPasswordHash(user: User): SafeUser {
  return {
    id: user.id,
    tenantId: user.tenantId,
    email: user.email,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    staffFunction: user.staffFunction,
    honorific: user.honorific,
    active: user.active,
    agendaAccess: user.agendaAccess,
    createdAt: user.createdAt,
  };
}

// Cross-tenant on purpose, unlike every other service in this app: a
// superadmin has no tenantId to scope through (see User entity comment), so
// this never touches TenancyContext/TenantContextInterceptor — it talks to
// iam.tenants/iam.users/iam.clinic_hours directly via plain
// @InjectRepository, the same way AuthService does for login. None of
// those tables carry RLS, so there's nothing to bypass; there's just
// genuinely no tenant to set.
@Injectable()
export class PlatformService {
  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(ClinicHour)
    private readonly clinicHours: Repository<ClinicHour>,
    private readonly dataSource: DataSource,
    private readonly twoFactor: TwoFactorService,
  ) {}

  async listTenants(): Promise<Tenant[]> {
    return this.tenants.find({ order: { createdAt: 'DESC' } });
  }

  async createTenant(dto: CreateTenantDto): Promise<Tenant> {
    const passwordHash = await argon2.hash(dto.adminPassword, {
      type: argon2.argon2id,
    });

    // A tenant with no admin would be unusable, so both rows are created
    // together — if the admin insert fails (duplicate email), the tenant
    // insert rolls back with it rather than leaving an orphaned clinic.
    return this.dataSource.transaction(async (manager) => {
      const tenant = await manager
        .getRepository(Tenant)
        .save(manager.getRepository(Tenant).create({ name: dto.name }));

      try {
        await manager.getRepository(User).save(
          manager.getRepository(User).create({
            tenantId: tenant.id,
            email: dto.adminEmail,
            firstName: dto.adminFirstName,
            lastName: dto.adminLastName,
            role: 'admin',
            passwordHash,
          }),
        );
      } catch (err) {
        if (
          err instanceof QueryFailedError &&
          (err as { code?: string }).code === UNIQUE_VIOLATION
        ) {
          throw new ConflictException('Ya existe un usuario con este email');
        }
        throw err;
      }

      // Same default the ClinicHoursSlots migration backfilled onto every
      // pre-existing tenant — without this, a brand-new clinic would show
      // up closed every day of the week until someone visits Configuración.
      await manager
        .getRepository(ClinicHour)
        .insert(defaultScheduleRows(tenant.id));

      // Al entrar por primera vez se le abre el asistente de configuración.
      await manager.query(
        `UPDATE iam.tenants SET setup_assistant_status = 'pending' WHERE id = $1`,
        [tenant.id],
      );

      // Los festivos nacionales, ya cargados; los autonómicos, al elegir la
      // comunidad en Configuración.
      const holidays = nationalHolidayRows(tenant.id);
      if (holidays.length > 0) {
        await manager.getRepository(ScheduleAbsence).insert(holidays);
      }

      // Same idea for antecedente_types (see PatientAntecedentes1733900000000,
      // which did this same seeding for every tenant that already existed
      // at the time) — but that table has FORCE ROW LEVEL SECURITY, unlike
      // iam.clinic_hours, so the insert needs app.tenant_id set for this
      // transaction first or the RLS policy's WITH CHECK rejects every row.
      await manager.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        tenant.id,
      ]);
      await manager
        .getRepository(AntecedenteType)
        .insert(defaultAntecedenteTypeRows(tenant.id));

      return tenant;
    });
  }

  private async findTenant(
    id: string,
    manager = this.tenants.manager,
  ): Promise<Tenant> {
    const tenant = await manager.findOne(Tenant, { where: { id } });
    if (!tenant) {
      throw new NotFoundException('Clínica no encontrada');
    }
    return tenant;
  }

  // Backs the clinic overview page (name + creation date header, above the
  // Pacientes/Usuarios sections) — findTenant() itself stays private since
  // every other caller already gets the tenant folded into a bigger
  // response (TenantSchedule, etc.).
  async getTenant(id: string): Promise<Tenant> {
    return this.findTenant(id);
  }

  async getSchedule(id: string): Promise<TenantSchedule> {
    const tenant = await this.findTenant(id);
    const rows = await this.clinicHours.find({ where: { tenantId: id } });
    return { tenantName: tenant.name, days: groupByWeekday(rows) };
  }

  async updateSchedule(
    id: string,
    dto: UpdateScheduleDto,
  ): Promise<TenantSchedule> {
    return withTenantSharedLock(this.dataSource, id, async (manager) => {
      const tenant = await this.findTenant(id, manager);
      assertNoOverlap(dto.days);

      await manager.transaction(async (transaction) => {
        await transaction.delete(ClinicHour, { tenantId: id });
        const rows = toRows(id, dto.days);
        if (rows.length > 0) {
          await transaction.insert(ClinicHour, rows);
        }
        await confirmSetupStep(transaction, id, 'hours');
      });

      const rows = await manager.find(ClinicHour, { where: { tenantId: id } });
      return { tenantName: tenant.name, days: groupByWeekday(rows) };
    });
  }

  async getAppointmentDefaults(id: string): Promise<TenantAppointmentDefaults> {
    const tenant = await this.findTenant(id);
    return { tenantName: tenant.name, ...appointmentDefaultsOf(tenant) };
  }

  async updateAppointmentDefaults(
    id: string,
    dto: UpdateAppointmentDefaultsDto,
  ): Promise<TenantAppointmentDefaults> {
    return withTenantSharedLock(this.dataSource, id, async (manager) => {
      const tenant = await this.findTenant(id, manager);
      applyAppointmentDefaults(tenant, dto);
      await manager.save(tenant);
      return { tenantName: tenant.name, ...appointmentDefaultsOf(tenant) };
    });
  }

  async getConsultationTemplate(
    id: string,
  ): Promise<ConsultationTemplateSetting> {
    const tenant = await this.findTenant(id);
    return {
      template: tenant.consultationTemplate,
      fields: resolveFields(
        tenant.consultationTemplate,
        tenant.consultationFields,
      ),
    };
  }

  // Only changes which fields the clinic's consulta form/view/PDF show —
  // never touches any existing consulta's data, and visibleFields() keeps
  // showing any field that already has text even if the new template
  // doesn't list it.
  async updateConsultationTemplate(
    id: string,
    template: ConsultationTemplate,
    fields?: string[],
  ): Promise<ConsultationTemplateSetting> {
    // Same shared tenant lock as the other writes here, so it never runs
    // in the middle of a backup restore of this clinic.
    return withTenantSharedLock(this.dataSource, id, async (manager) => {
      const tenant = await this.findTenant(id, manager);
      tenant.consultationTemplate = template;
      // Sin lista, la clínica vuelve a usar los campos de su plantilla.
      tenant.consultationFields = fields ?? null;
      await manager.save(tenant);
      return {
        template: tenant.consultationTemplate,
        fields: resolveFields(template, tenant.consultationFields),
      };
    });
  }

  async getClinicProfile(id: string): Promise<ClinicProfile> {
    const tenant = await this.findTenant(id);
    return toClinicProfile(tenant);
  }

  async updateClinicProfile(
    id: string,
    input: UpdateClinicProfileInput,
  ): Promise<ClinicProfile> {
    return withTenantSharedLock(this.dataSource, id, async (manager) => {
      const tenant = await this.findTenant(id, manager);
      applyClinicProfile(tenant, input);
      await manager.save(tenant);
      return toClinicProfile(tenant);
    });
  }

  // --- Users, scoped to a clinic chosen by superadmin -----------------
  // Same "iam.users has no RLS, filter by tenantId explicitly" rule as
  // UsersService, just with the tenant coming from the route instead of
  // the caller's own JWT.

  async listUsers(
    tenantId: string,
  ): Promise<(SafeUser & { twoFactorEnabled: boolean })[]> {
    await this.findTenant(tenantId);
    const users = await this.users.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
    const enabled = await this.twoFactor.enabledAmong(users.map((u) => u.id));
    return users.map((user) => ({
      ...stripPasswordHash(user),
      twoFactorEnabled: enabled.has(user.id),
    }));
  }

  async createUser(tenantId: string, dto: CreateUserDto): Promise<SafeUser> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await this.findTenant(tenantId, manager);
      const passwordHash = await argon2.hash(dto.password, {
        type: argon2.argon2id,
      });
      const user = manager.create(User, {
        tenantId,
        email: dto.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: dto.role,
        staffFunction: dto.role === 'admin' ? dto.staffFunction || null : null,
        passwordHash,
      });

      try {
        const saved = await manager.save(user);
        return stripPasswordHash(saved);
      } catch (err) {
        if (
          err instanceof QueryFailedError &&
          (err as { code?: string }).code === UNIQUE_VIOLATION
        ) {
          throw new ConflictException('Ya existe un usuario con este email');
        }
        throw err;
      }
    });
  }

  private async findUserInTenant(
    tenantId: string,
    userId: string,
    manager: EntityManager,
  ): Promise<User> {
    const user = await manager.findOne(User, {
      where: { id: userId, tenantId },
    });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    return user;
  }

  async updateUser(
    tenantId: string,
    userId: string,
    dto: UpdateUserDto,
  ): Promise<SafeUser> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const user = await this.findUserInTenant(tenantId, userId, manager);
      if (dto.firstName !== undefined) user.firstName = dto.firstName;
      if (dto.lastName !== undefined) user.lastName = dto.lastName;
      if (dto.username !== undefined) user.username = dto.username || null;
      if (dto.role !== undefined) user.role = dto.role;
      if (dto.staffFunction !== undefined)
        user.staffFunction = dto.staffFunction || null;
      if (user.role !== 'admin') user.staffFunction = null;

      try {
        const saved = await manager.save(user);
        return stripPasswordHash(saved);
      } catch (err) {
        if (
          err instanceof QueryFailedError &&
          (err as { code?: string }).code === UNIQUE_VIOLATION
        ) {
          throw new ConflictException(
            'Ya existe un usuario con este email o nombre de usuario',
          );
        }
        throw err;
      }
    });
  }

  // El único administrador de una clínica no tiene quién se lo restablezca.
  async resetTwoFactor(
    tenantId: string,
    userId: string,
    actor: CurrentUserPayload,
  ): Promise<void> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const user = await this.findUserInTenant(tenantId, userId, manager);
      await this.twoFactor.reset(manager, user, actor);
    });
  }

  async resetPassword(
    tenantId: string,
    userId: string,
    dto: ResetPasswordDto,
  ): Promise<void> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const user = await this.findUserInTenant(tenantId, userId, manager);
      user.passwordHash = await argon2.hash(dto.newPassword, {
        type: argon2.argon2id,
      });
      // Cierra las sesiones abiertas con la contraseña anterior.
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await manager.save(user);
    });
  }
}
