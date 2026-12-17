import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../iam/entities/tenant.entity';
import { HolidaysController } from './holidays/holidays.controller';
import { HolidaysService } from './holidays/holidays.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([Tenant])],
  // HolidaysController antes: /settings/holidays no debe caer en ninguna
  // ruta con parámetro de SettingsController.
  controllers: [HolidaysController, SettingsController],
  providers: [SettingsService, HolidaysService],
  exports: [SettingsService],
})
export class SettingsModule {}
