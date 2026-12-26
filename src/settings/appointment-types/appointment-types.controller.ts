import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../iam/current-user.decorator';
import type { CurrentUserPayload } from '../../iam/current-user.decorator';
import { JwtAuthGuard } from '../../iam/jwt-auth.guard';
import { Roles } from '../../iam/roles.decorator';
import { RolesGuard } from '../../iam/roles.guard';
import {
  CreateAppointmentTypeDto,
  UpdateAppointmentTypeDto,
} from '../dto/appointment-type.dto';
import {
  AppointmentTypesService,
  typeAllows,
} from './appointment-types.service';

// Lo lee quien da citas (la Agenda lo ofrece); solo administración lo cambia.
// Un profesional, que solo se da citas a sí mismo, recibe los que atiende.
@Controller('settings/appointment-types')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AppointmentTypesController {
  constructor(private readonly types: AppointmentTypesService) {}

  @Get()
  @Roles('admin', 'profesional', 'recepcion')
  async list(@CurrentUser() user: CurrentUserPayload) {
    const types = await this.types.list(user.tenantId as string);
    return user.role === 'profesional'
      ? types.filter((type) => typeAllows(type, user.userId))
      : types;
  }

  @Post()
  @Roles('admin')
  create(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateAppointmentTypeDto,
  ) {
    return this.types.create(user.tenantId as string, dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentTypeDto,
  ) {
    return this.types.update(user.tenantId as string, id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  archive(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.types.archive(user.tenantId as string, id);
  }
}
