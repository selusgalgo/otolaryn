import {
  Body,
  Controller,
  Get,
  Patch,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  CurrentUser,
  type CurrentUserPayload,
} from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import { SetupAssistantDto } from './dto/setup-assistant.dto';
import { SetupReviewsDto } from './dto/setup-reviews.dto';
import { SetupStatusService } from './setup-status.service';

// La puesta en marcha es cosa del administrador (pase o no consulta): ni
// profesionales ni recepción la ven ni la marcan.
@Controller('settings/setup-status')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin')
export class SetupStatusController {
  constructor(private readonly setup: SetupStatusService) {}

  @Get()
  status() {
    return this.setup.status();
  }

  @Patch('reviews')
  reviews(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: SetupReviewsDto,
  ) {
    return this.setup.setReviews(user.userId, dto);
  }

  @Patch('assistant')
  assistant(@Body() dto: SetupAssistantDto) {
    return this.setup.updateAssistant(dto);
  }
}
