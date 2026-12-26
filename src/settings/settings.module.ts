import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../iam/entities/tenant.entity';
import { AppointmentTypesController } from './appointment-types/appointment-types.controller';
import { AppointmentTypesService } from './appointment-types/appointment-types.service';
import { HolidaysController } from './holidays/holidays.controller';
import { HolidaysService } from './holidays/holidays.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { SetupStatusController } from './setup-status.controller';
import { SetupStatusService } from './setup-status.service';
import { TenancyModule } from '../tenancy/tenancy.module';

@Module({
  imports: [TypeOrmModule.forFeature([Tenant]), TenancyModule],
  // HolidaysController y AppointmentTypesController antes: sus rutas no deben
  // caer en ninguna con parámetro de SettingsController.
  controllers: [
    HolidaysController,
    AppointmentTypesController,
    SetupStatusController,
    SettingsController,
  ],
  providers: [
    SettingsService,
    HolidaysService,
    AppointmentTypesService,
    SetupStatusService,
  ],
  exports: [SettingsService],
})
export class SettingsModule {}
