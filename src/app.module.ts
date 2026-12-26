import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';
import { AccessLogModule } from './access-log/access-log.module';
import { AccountModule } from './account/account.module';
import { AntecedentesModule } from './antecedentes/antecedentes.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AppointmentsModule } from './appointments/appointments.module';
import { BackupsModule } from './backups/backups.module';
import { ClinicalEntriesModule } from './clinical-entries/clinical-entries.module';
import { ConsentsModule } from './consents/consents.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DatabaseModule } from './database/database.module';
import { IamModule } from './iam/iam.module';
import { InsuranceModule } from './insurance/insurance.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { PatientsModule } from './patients/patients.module';
import { PdfModule } from './pdf/pdf.module';
import { PlatformModule } from './platform/platform.module';
import { SepaModule } from './sepa/sepa.module';
import { SettingsModule } from './settings/settings.module';
import { TenancyModule } from './tenancy/tenancy.module';
import { UsersModule } from './users/users.module';
import { WhatsappBookingModule } from './whatsapp-booking/whatsapp-booking.module';

@Module({
  imports: [
    SentryModule.forRoot(),
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    // Primero entre los módulos de negocio: su middleware decide si la
    // petición puede seguir antes que cualquier otro.
    MaintenanceModule,
    TenancyModule,
    IamModule,
    PatientsModule,
    ClinicalEntriesModule,
    AppointmentsModule,
    BackupsModule,
    DashboardModule,
    UsersModule,
    PlatformModule,
    AccountModule,
    SettingsModule,
    AntecedentesModule,
    InsuranceModule,
    PdfModule,
    AccessLogModule,
    ConsentsModule,
    SepaModule,
    WhatsappBookingModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: SentryGlobalFilter },
  ],
})
export class AppModule {}
