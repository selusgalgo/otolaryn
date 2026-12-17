import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../iam/current-user.decorator';
import type { CurrentUserPayload } from '../../iam/current-user.decorator';
import { JwtAuthGuard } from '../../iam/jwt-auth.guard';
import { Roles } from '../../iam/roles.decorator';
import { RolesGuard } from '../../iam/roles.guard';
import {
  CreateHolidayDto,
  SetHolidayRegionDto,
  UpdateHolidayDto,
} from '../dto/holiday.dto';
import { HolidaysService } from './holidays.service';

// Solo administración, como el resto de horarios y ausencias. La Agenda ve
// los festivos a través de GET /settings/schedule, como cualquier cierre.
@Controller('settings/holidays')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class HolidaysController {
  constructor(private readonly holidays: HolidaysService) {}

  @Get()
  list(@CurrentUser() user: CurrentUserPayload) {
    return this.holidays.list(user.tenantId as string);
  }

  @Put('region')
  setRegion(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: SetHolidayRegionDto,
  ) {
    return this.holidays.setRegion(user.tenantId as string, dto.region);
  }

  @Post()
  create(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateHolidayDto,
  ) {
    return this.holidays.create(user.tenantId as string, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHolidayDto,
  ) {
    return this.holidays.update(user.tenantId as string, id, dto);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.holidays.remove(user.tenantId as string, id);
  }
}
