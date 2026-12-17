import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { AppointmentType } from '../../iam/entities/appointment-type.entity';
import { passesConsultationSql } from '../../iam/practitioner.util';
import type {
  CreateAppointmentTypeDto,
  UpdateAppointmentTypeDto,
} from '../dto/appointment-type.dto';

// Lo que cabe en el menú de WhatsApp, como hasta ahora.
export const MAX_WHATSAPP_TYPES = 8;

export interface AppointmentTypeView {
  id: string;
  name: string;
  durationMinutes: number;
  // Vacío: cualquiera que pase consulta.
  practitionerIds: string[];
  whatsapp: boolean;
}

function view(type: AppointmentType): AppointmentTypeView {
  return {
    id: type.id,
    name: type.name,
    durationMinutes: type.durationMinutes,
    practitionerIds: type.practitionerIds,
    whatsapp: type.whatsapp,
  };
}

// Si lo puede atender ese profesional.
export function typeAllows(
  type: { practitionerIds: string[] },
  practitionerId: string,
): boolean {
  return (
    type.practitionerIds.length === 0 ||
    type.practitionerIds.includes(practitionerId)
  );
}

// Los tipos que se ofrecen por WhatsApp, con quién los atiende de entre los
// habilitados para WhatsApp. Uno que no atiende ninguno de ellos no se ofrece.
export async function whatsappVisitTypes(
  manager: EntityManager,
  tenantId: string,
  whatsappPractitionerIds: string[],
): Promise<AppointmentTypeView[]> {
  const types = await manager.find(AppointmentType, {
    where: { tenantId, whatsapp: true, archivedAt: IsNull() },
    order: { position: 'ASC', name: 'ASC' },
  });
  return types
    .map((type) => ({
      ...view(type),
      practitionerIds: whatsappPractitionerIds.filter((id) =>
        typeAllows(type, id),
      ),
    }))
    .filter((type) => type.practitionerIds.length > 0)
    .slice(0, MAX_WHATSAPP_TYPES);
}

// El tipo de una cita: de esta clínica y, si es nuevo para la cita, todavía en
// el catálogo. Comprueba que el profesional lo atiende.
export async function assertAppointmentType(
  manager: EntityManager,
  tenantId: string,
  typeId: string,
  practitionerId: string | null,
  options: { allowArchived?: boolean } = {},
): Promise<AppointmentType> {
  const type = await manager.findOne(AppointmentType, {
    where: { id: typeId, tenantId },
  });
  if (!type || (type.archivedAt && !options.allowArchived)) {
    throw new BadRequestException('Ese tipo de cita ya no está en el catálogo');
  }
  if (practitionerId && !typeAllows(type, practitionerId)) {
    throw new BadRequestException(`Este profesional no atiende «${type.name}»`);
  }
  return type;
}

// Catálogo de tipos de cita de la clínica (Configuración → Citas). La Agenda
// lo ofrece al dar una cita y WhatsApp, los marcados para WhatsApp.
@Injectable()
export class AppointmentTypesService {
  constructor(private readonly dataSource: DataSource) {}

  async list(
    tenantId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<AppointmentTypeView[]> {
    const types = await manager.find(AppointmentType, {
      where: { tenantId, archivedAt: IsNull() },
      order: { position: 'ASC', name: 'ASC' },
    });
    return types.map(view);
  }

  async create(
    tenantId: string,
    dto: CreateAppointmentTypeDto,
  ): Promise<AppointmentTypeView[]> {
    return this.dataSource.transaction(async (manager) => {
      const name = dto.name.trim();
      await this.assertValid(manager, tenantId, null, { ...dto, name });
      const [{ next }] = await manager.query<{ next: number }[]>(
        `SELECT COALESCE(max(position) + 1, 0)::integer AS next
           FROM iam.appointment_types WHERE tenant_id = $1`,
        [tenantId],
      );
      await manager.insert(AppointmentType, {
        tenantId,
        name,
        durationMinutes: dto.durationMinutes,
        practitionerIds: dto.practitionerIds,
        whatsapp: dto.whatsapp,
        position: next,
      });
      return this.list(tenantId, manager);
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateAppointmentTypeDto,
  ): Promise<AppointmentTypeView[]> {
    return this.dataSource.transaction(async (manager) => {
      const type = await this.findActive(manager, tenantId, id);
      const next = {
        name: dto.name?.trim() ?? type.name,
        durationMinutes: dto.durationMinutes ?? type.durationMinutes,
        practitionerIds: dto.practitionerIds ?? type.practitionerIds,
        whatsapp: dto.whatsapp ?? type.whatsapp,
      };
      await this.assertValid(manager, tenantId, id, next);
      await manager.update(AppointmentType, { id, tenantId }, next);
      return this.list(tenantId, manager);
    });
  }

  // Sale del catálogo, pero las citas que ya lo tienen no lo pierden.
  async archive(tenantId: string, id: string): Promise<AppointmentTypeView[]> {
    return this.dataSource.transaction(async (manager) => {
      await this.findActive(manager, tenantId, id);
      await manager.update(
        AppointmentType,
        { id, tenantId },
        { archivedAt: new Date() },
      );
      return this.list(tenantId, manager);
    });
  }

  private async findActive(
    manager: EntityManager,
    tenantId: string,
    id: string,
  ): Promise<AppointmentType> {
    const type = await manager.findOne(AppointmentType, {
      where: { id, tenantId, archivedAt: IsNull() },
    });
    if (!type) throw new NotFoundException('Tipo de cita no encontrado');
    return type;
  }

  private async assertValid(
    manager: EntityManager,
    tenantId: string,
    id: string | null,
    type: Omit<CreateAppointmentTypeDto, 'durationMinutes'>,
  ): Promise<void> {
    if (!type.name) {
      throw new BadRequestException('Indica el nombre del tipo de cita');
    }
    const [{ clash, whatsapp }] = await manager.query<
      { clash: boolean | null; whatsapp: number }[]
    >(
      `SELECT
         bool_or(lower(btrim(name)) = lower($3)) AS clash,
         count(*) FILTER (WHERE whatsapp)::integer AS whatsapp
       FROM iam.appointment_types
       WHERE tenant_id = $1 AND archived_at IS NULL
         AND ($2::uuid IS NULL OR id <> $2::uuid)`,
      [tenantId, id, type.name],
    );
    if (clash) {
      throw new ConflictException('Ya hay un tipo de cita con ese nombre');
    }
    if (type.whatsapp && whatsapp >= MAX_WHATSAPP_TYPES) {
      throw new BadRequestException(
        `WhatsApp ofrece como mucho ${MAX_WHATSAPP_TYPES} tipos de cita`,
      );
    }
    if (type.practitionerIds.length > 0) {
      const rows = await manager.query<unknown[]>(
        `SELECT id FROM iam.users u
          WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND active = true
            AND ${passesConsultationSql('u')}`,
        [tenantId, type.practitionerIds],
      );
      if (rows.length !== type.practitionerIds.length) {
        throw new BadRequestException(
          'Elige profesionales activos que pasen consulta',
        );
      }
    }
  }
}
