import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AgendaAccessGuard } from '../iam/agenda-access.guard';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';

// DELETE is a narrow admin/recepcion override (see
// AppointmentsService.softDelete) — cancelling stays the normal PATCH
// { status: 'cancelled' } for everyone else. AgendaAccessGuard after
// RolesGuard — a profesional an admin has turned Agenda access off for
// loses this whole module, see that guard's comment.
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard, AgendaAccessGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin', 'profesional', 'recepcion')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Post('patients/:patientId/appointments')
  create(
    @CurrentUser() user: CurrentUserPayload,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: CreateAppointmentDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.appointments.create(patientId, dto, user, idempotencyKey);
  }

  @Get('appointments')
  findAll(
    @CurrentUser() user: CurrentUserPayload,
    @Query() query: ListAppointmentsQueryDto,
  ) {
    return this.appointments.findAll(query, user);
  }

  // Antes que appointments/:id, o la tomaría por un id.
  @Get('appointments/outside-schedule')
  @Roles('admin', 'recepcion')
  findOutsideSchedule() {
    return this.appointments.findOutsideSchedule();
  }

  // Antes que appointments/:id, igual que outside-schedule. Todos los roles
  // de la Agenda; a un profesional solo le salen las suyas. practitionerId:
  // las de uno, para el administrador que mira solo su consulta en Inicio.
  @Get('appointments/unclosed')
  findUnclosed(
    @CurrentUser() user: CurrentUserPayload,
    @Query('practitionerId', new ParseUUIDPipe({ optional: true }))
    practitionerId?: string,
  ) {
    return this.appointments.findUnclosed(user, practitionerId);
  }

  @Get('appointments/:id')
  async findOne(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const appointment = await this.appointments.findOneWithNames(id, user);
    // Same rule as the list and update: a profesional only sees their own
    // citas. 404, not 403, so ids of other doctors' citas aren't confirmed.
    if (
      user.role === 'profesional' &&
      appointment.practitionerId !== user.userId
    ) {
      throw new NotFoundException('Cita no encontrada');
    }
    return appointment;
  }

  @Patch('appointments/:id')
  update(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return this.appointments.update(id, dto, user);
  }

  @Delete('appointments/:id')
  @Roles('admin', 'recepcion')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.appointments.softDelete(id);
  }
}
