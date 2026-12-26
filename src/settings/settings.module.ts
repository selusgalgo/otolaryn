import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../iam/entities/tenant.entity';
import { AppointmentTypesController } from './appointment-types/appointment-types.controller';
import { AppointmentTypesService } from './appointment-types/appointment-types.service';
import { HolidaysController } from './holidays/holidays.controller';
import { HolidaysService } from './holidays/holidays.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([Tenant])],
  // HolidaysController y AppointmentTypesController antes: sus rutas no deben
  // caer en ninguna con parámetro de SettingsController.
  controllers: [
    HolidaysController,
    AppointmentTypesController,
    SettingsController,
  ],
  providers: [SettingsService, HolidaysService, AppointmentTypesService],
  exports: [SettingsService],
})
export class SettingsModule {}
