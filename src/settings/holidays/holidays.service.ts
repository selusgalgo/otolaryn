import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  In,
  MoreThanOrEqual,
  Not,
  IsNull,
} from 'typeorm';
import {
  ScheduleAbsence,
  type HolidayScope,
} from '../../iam/entities/schedule-absence.entity';
import { Tenant } from '../../iam/entities/tenant.entity';
import { clinicLocalTime } from '../availability';
import { withTenantSharedLock } from '../../tenancy/tenant-operation-lock';
import type { CreateHolidayDto, UpdateHolidayDto } from '../dto/holiday.dto';
import {
  CATALOG_YEARS,
  HOLIDAY_REGIONS,
  isHolidayRegion,
  officialHolidays,
} from './spain-holidays';

export interface Holiday {
  id: string;
  date: string;
  name: string;
  scope: HolidayScope;
}

export interface HolidaySettings {
  // Comunidad autónoma elegida; null si aún no se ha elegido.
  region: string | null;
  regions: { code: string; name: string }[];
  // Años del calendario oficial que se pueden cargar.
  officialYears: number[];
  // Desde hoy.
  holidays: Holiday[];
}

// Festivos de la clínica: filas de iam.schedule_absences de toda la clínica,
// de un día y con holidayScope. Así bloquean las citas igual que un cierre en
// la API, en la Agenda y en WhatsApp, sin una regla más que mantener.
@Injectable()
export class HolidaysService {
  constructor(private readonly dataSource: DataSource) {}

  async list(
    tenantId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<HolidaySettings> {
    const tenant = await manager.findOneOrFail(Tenant, {
      where: { id: tenantId },
    });
    const rows = await manager.find(ScheduleAbsence, {
      where: {
        tenantId,
        holidayScope: Not(IsNull()),
        endsOn: MoreThanOrEqual(today()),
      },
      order: { startsOn: 'ASC' },
    });
    return {
      region: tenant.holidayRegion,
      regions: HOLIDAY_REGIONS.map(({ code, name }) => ({ code, name })),
      officialYears: CATALOG_YEARS,
      holidays: rows.map((row) => ({
        id: row.id,
        date: row.startsOn,
        name: row.reason ?? '',
        scope: row.holidayScope as HolidayScope,
      })),
    };
  }

  // Guarda la comunidad y vuelve a cargar, desde hoy, los festivos nacionales
  // y autonómicos del calendario oficial: los que se hubieran borrado o
  // cambiado vuelven a como dice el BOE. Los locales no se tocan, y un día
  // que ya es festivo local se queda como está.
  async setRegion(
    tenantId: string,
    region: string | null,
  ): Promise<HolidaySettings> {
    if (region !== null && !isHolidayRegion(region)) {
      throw new BadRequestException('Elige una comunidad autónoma de la lista');
    }
    return withTenantSharedLock(this.dataSource, tenantId, (manager) =>
      manager.transaction(async (transaction) => {
        const from = today();
        await transaction.update(Tenant, tenantId, { holidayRegion: region });
        await transaction.delete(ScheduleAbsence, {
          tenantId,
          holidayScope: In(['national', 'regional']),
          startsOn: MoreThanOrEqual(from),
        });
        const locals = new Set(
          (
            await transaction.find(ScheduleAbsence, {
              where: {
                tenantId,
                holidayScope: 'local',
                startsOn: MoreThanOrEqual(from),
              },
            })
          ).map((row) => row.startsOn),
        );
        const official = officialHolidays(region, from).filter(
          (holiday) => !locals.has(holiday.date),
        );
        if (official.length > 0) {
          await transaction.insert(
            ScheduleAbsence,
            official.map((holiday) => holidayRow(tenantId, holiday)),
          );
        }
        return this.list(tenantId, transaction);
      }),
    );
  }

  // Un festivo local (o cualquiera que falte), a mano.
  async create(
    tenantId: string,
    dto: CreateHolidayDto,
  ): Promise<HolidaySettings> {
    assertNotPast(dto.date);
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      await assertFreeDay(manager, tenantId, dto.date);
      await manager.insert(
        ScheduleAbsence,
        holidayRow(tenantId, {
          date: dto.date,
          name: dto.name,
          scope: 'local',
        }),
      );
      return this.list(tenantId, manager);
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateHolidayDto,
  ): Promise<HolidaySettings> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const row = await findHoliday(manager, tenantId, id);
      if (dto.date !== undefined && dto.date !== row.startsOn) {
        assertNotPast(dto.date);
        await assertFreeDay(manager, tenantId, dto.date);
        row.startsOn = dto.date;
        row.endsOn = dto.date;
      }
      if (dto.name !== undefined) row.reason = cleanName(dto.name);
      await manager.save(row);
      return this.list(tenantId, manager);
    });
  }

  async remove(tenantId: string, id: string): Promise<HolidaySettings> {
    return withTenantSharedLock(this.dataSource, tenantId, async (manager) => {
      const row = await findHoliday(manager, tenantId, id);
      await manager.delete(ScheduleAbsence, { id: row.id, tenantId });
      return this.list(tenantId, manager);
    });
  }
}

// Los festivos nacionales desde hoy, para una clínica recién creada (como hace
// la migración Holidays con las que ya existían).
export function nationalHolidayRows(
  tenantId: string,
): Partial<ScheduleAbsence>[] {
  return officialHolidays(null, today()).map((holiday) =>
    holidayRow(tenantId, holiday),
  );
}

function today(): string {
  return clinicLocalTime(new Date()).dateKey;
}

function cleanName(name: string): string {
  const clean = name.trim();
  if (!clean) throw new BadRequestException('Indica el nombre del festivo');
  return clean;
}

function assertNotPast(date: string): void {
  if (date < today()) throw new BadRequestException('Ese día ya ha pasado');
}

function holidayRow(
  tenantId: string,
  holiday: { date: string; name: string; scope: HolidayScope },
): Partial<ScheduleAbsence> {
  return {
    tenantId,
    userId: null,
    startsOn: holiday.date,
    endsOn: holiday.date,
    startTime: null,
    endTime: null,
    reason: cleanName(holiday.name),
    holidayScope: holiday.scope,
  };
}

async function findHoliday(
  manager: EntityManager,
  tenantId: string,
  id: string,
): Promise<ScheduleAbsence> {
  const row = await manager.findOne(ScheduleAbsence, {
    where: { id, tenantId, holidayScope: Not(IsNull()) },
  });
  if (!row) throw new NotFoundException('Festivo no encontrado');
  return row;
}

async function assertFreeDay(
  manager: EntityManager,
  tenantId: string,
  date: string,
): Promise<void> {
  const taken = await manager.exists(ScheduleAbsence, {
    where: { tenantId, holidayScope: Not(IsNull()), startsOn: date },
  });
  if (taken) throw new ConflictException('Ya hay un festivo ese día');
}
