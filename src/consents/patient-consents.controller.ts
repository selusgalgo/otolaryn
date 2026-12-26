import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import { SignConsentDto } from './dto/sign-consent.dto';
import { PatientConsentsService } from './patient-consents.service';

// Las firmas de un paciente. Todos los roles de la clínica entran; qué tipo
// puede recoger, revocar o abrir cada uno lo decide PatientConsentsService
// (ver consent-rules.ts), no la interfaz.
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin', 'profesional', 'recepcion')
export class PatientConsentsController {
  constructor(private readonly consents: PatientConsentsService) {}

  @Get('patients/:patientId/consents')
  list(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.consents.listForPatient(patientId, user);
  }

  @Post('patients/:patientId/consents')
  sign(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: SignConsentDto,
  ) {
    return this.consents.sign(patientId, user, dto);
  }

  @Post('patient-consents/:id/revoke')
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.consents.revoke(id, user);
  }
}
