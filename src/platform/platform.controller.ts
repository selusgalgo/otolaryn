import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { PatientsService } from '../patients/patients.service';
import {
  logoFileToDataUri,
  MAX_LOGO_UPLOAD_BYTES,
} from '../settings/clinic-logo.util';
import { parseClinicProfileFields } from '../settings/clinic-profile.util';
import { UpdateAppointmentDefaultsDto } from '../settings/dto/update-appointment-defaults.dto';
import { UpdateConsultationTemplateDto } from '../settings/dto/update-consultation-template.dto';
import { UpdateScheduleDto } from '../settings/dto/update-schedule.dto';
import { UpdateWhatsappPlatformDto } from '../settings/dto/update-whatsapp-settings.dto';
import { SettingsService } from '../settings/settings.service';
import { RouteTenantContextInterceptor } from '../tenancy/route-tenant-context.interceptor';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { ResetPasswordDto } from '../users/dto/reset-password.dto';
import { UpdateUserDto } from '../users/dto/update-user.dto';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { PlatformService } from './platform.service';

// No TenantContextInterceptor here, deliberately — a superadmin's JWT
// carries no tenant_id (see User entity comment), and this controller's
// whole purpose is to operate across every tenant, not inside one.
@Controller('platform/tenants')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('superadmin')
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly patients: PatientsService,
    private readonly settings: SettingsService,
  ) {}

  @Get(':id/whatsapp-booking')
  getWhatsappSettings(@Param('id', ParseUUIDPipe) id: string) {
    return this.settings.getWhatsappSettings(id);
  }

  @Patch(':id/whatsapp-booking')
  updateWhatsappPlatform(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWhatsappPlatformDto,
  ) {
    return this.settings.updateWhatsappPlatform(id, dto.platformEnabled);
  }

  @Get()
  findAll() {
    return this.platform.listTenants();
  }

  @Post()
  create(@Body() dto: CreateTenantDto) {
    return this.platform.createTenant(dto);
  }

  // Backs the clinic overview page's header (name + creation date).
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.platform.getTenant(id);
  }

  // Unlike SettingsController (admin, own clinic only), :id here can be
  // any clinic — superadmin has no tenant of its own to default to.
  @Get(':id/schedule')
  getSchedule(@Param('id', ParseUUIDPipe) id: string) {
    return this.platform.getSchedule(id);
  }

  @Patch(':id/schedule')
  updateSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateScheduleDto,
  ) {
    return this.platform.updateSchedule(id, dto);
  }

  @Get(':id/appointment-defaults')
  getAppointmentDefaults(@Param('id', ParseUUIDPipe) id: string) {
    return this.platform.getAppointmentDefaults(id);
  }

  @Patch(':id/appointment-defaults')
  updateAppointmentDefaults(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentDefaultsDto,
  ) {
    return this.platform.updateAppointmentDefaults(id, dto);
  }

  @Get(':id/consultation-template')
  getConsultationTemplate(@Param('id', ParseUUIDPipe) id: string) {
    return this.platform.getConsultationTemplate(id);
  }

  @Patch(':id/consultation-template')
  updateConsultationTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConsultationTemplateDto,
  ) {
    return this.platform.updateConsultationTemplate(
      id,
      dto.template,
      dto.fields,
    );
  }

  @Get(':id/clinic-profile')
  getClinicProfile(@Param('id', ParseUUIDPipe) id: string) {
    return this.platform.getClinicProfile(id);
  }

  // Same multipart shape as SettingsController's own clinic-profile PATCH
  // — see logoFileToDataUri for the validation both share.
  @Patch(':id/clinic-profile')
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_LOGO_UPLOAD_BYTES },
    }),
  )
  async updateClinicProfile(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Record<string, unknown>,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const fields = parseClinicProfileFields(body);
    // See SettingsController's own clinic-profile PATCH for why size > 0,
    // not just truthiness, is what means "a file was actually chosen".
    const hasFile = Boolean(file && file.size > 0);
    const removeLogo = body.removeLogo === 'true';
    if (hasFile && removeLogo) {
      throw new BadRequestException(
        'No se puede subir un logo nuevo y quitarlo a la vez',
      );
    }
    const logo = hasFile
      ? await logoFileToDataUri(file!)
      : removeLogo
        ? null
        : undefined;

    return this.platform.updateClinicProfile(id, { ...fields, logo });
  }

  // Solo cuántos pacientes tiene la clínica. Eiduo es encargado del
  // tratamiento y para dar soporte no necesita nombres, DNI ni teléfonos:
  // antes esta ruta devolvía el listado completo. RouteTenantContextInterceptor
  // abre la misma transacción con RLS que TenantContextInterceptor, apuntada
  // a :id en vez de a la clínica del usuario.
  @Get(':id/patients/count')
  @UseInterceptors(RouteTenantContextInterceptor)
  async countPatients(): Promise<{ total: number }> {
    const { total } = await this.patients.findAll(1, 1);
    return { total };
  }

  @Get(':id/users')
  listUsers(@Param('id', ParseUUIDPipe) id: string) {
    return this.platform.listUsers(id);
  }

  @Post(':id/users')
  createUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateUserDto,
  ) {
    return this.platform.createUser(id, dto);
  }

  @Patch(':id/users/:userId')
  updateUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.platform.updateUser(id, userId, dto);
  }

  @Patch(':id/users/:userId/password')
  resetUserPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: ResetPasswordDto,
  ) {
    return this.platform.resetPassword(id, userId, dto);
  }

  @Delete(':id/users/:userId/two-factor')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetUserTwoFactor(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    await this.platform.resetTwoFactor(id, userId, user);
  }
}
