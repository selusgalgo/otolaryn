import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Put,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { Tenant } from '../iam/entities/tenant.entity';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { UpdateMaintenanceDto } from './dto/update-maintenance.dto';
import { MaintenanceHealthService } from './maintenance-health.service';
import { MaintenanceService } from './maintenance.service';

// Aviso para la clínica de quien llama. La web lo consulta al cargar cada
// pantalla y cada pocos segundos mientras está abierta.
@Controller('maintenance')
@UseGuards(JwtAuthGuard)
export class MaintenanceStatusController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  status(@CurrentUser() user: CurrentUserPayload) {
    return { notice: this.maintenance.notice(user.tenantId) };
  }
}

@Controller('platform/maintenance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('superadmin')
export class PlatformMaintenanceController {
  constructor(
    private readonly maintenance: MaintenanceService,
    private readonly health: MaintenanceHealthService,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async show() {
    // Si la base de datos no responde, el estado se tiene que poder ver y
    // cambiar igualmente: sin lista de clínicas solo se podrá aplicar a todas.
    const clinics = await this.tenants
      .find({ select: { id: true, name: true }, order: { name: 'ASC' } })
      .catch(() => null);
    return {
      state: this.maintenance.state(),
      history: this.maintenance.history(),
      clinics,
    };
  }

  @Get('health')
  @Header('Cache-Control', 'no-store')
  async checks() {
    return { checks: await this.health.checks() };
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  async update(
    @Body() dto: UpdateMaintenanceDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const tenantIds = dto.mode === 'normal' ? [] : (dto.tenantIds ?? []);
    if (tenantIds.length > 0) {
      const found = await this.tenants.count({ where: { id: In(tenantIds) } });
      if (found !== tenantIds.length) {
        throw new BadRequestException(
          'Alguna de las clínicas seleccionadas ya no existe. Actualiza la página.',
        );
      }
    }
    const nextUpdateAt =
      dto.mode !== 'normal' && dto.nextUpdateAt
        ? new Date(dto.nextUpdateAt)
        : null;
    if (nextUpdateAt && nextUpdateAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'La próxima actualización del aviso debe ser una fecha futura.',
      );
    }
    return this.maintenance.update(
      {
        revision: dto.revision,
        mode: dto.mode,
        title: dto.title,
        message: dto.message,
        reason: dto.reason,
        tenantIds,
        nextUpdateAt: nextUpdateAt?.toISOString() ?? null,
      },
      {
        id: user.userId,
        name:
          `${user.firstName} ${user.lastName}`.trim() || 'Superadministración',
      },
    );
  }
}
