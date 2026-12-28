import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AntecedenteType } from '../antecedentes/entities/antecedente-type.entity';
import { ConsentTemplate } from '../consents/entities/consent-template.entity';
import { PatientConsent } from '../consents/entities/patient-consent.entity';
import { PatientAntecedente } from '../antecedentes/entities/patient-antecedente.entity';
import { AppointmentType } from '../iam/entities/appointment-type.entity';
import { ClinicHour } from '../iam/entities/clinic-hour.entity';
import { PractitionerHour } from '../iam/entities/practitioner-hour.entity';
import { PractitionerSchedulePeriod } from '../iam/entities/practitioner-schedule-period.entity';
import { TrustedDevice } from '../iam/entities/trusted-device.entity';
import { TwoFactorEvent } from '../iam/entities/two-factor-event.entity';
import { UserTwoFactor } from '../iam/entities/user-two-factor.entity';
import { ScheduleAbsence } from '../iam/entities/schedule-absence.entity';
import { Tenant } from '../iam/entities/tenant.entity';
import { User } from '../iam/entities/user.entity';
import { InsuranceEntity } from '../insurance/entities/insurance-entity.entity';
import { Patient } from '../patients/entities/patient.entity';
import { Appointment } from '../appointments/entities/appointment.entity';
import { SigningCertificate } from '../pdf/entities/signing-certificate.entity';
import { ClinicalEntry } from '../clinical-entries/entities/clinical-entry.entity';
import { ClinicalEntryAttachment } from '../clinical-entries/entities/clinical-entry-attachment.entity';
import { ClinicalEntryRevision } from '../clinical-entries/entities/clinical-entry-revision.entity';
import { ClinicalEntryAddendum } from '../clinical-entries/entities/clinical-entry-addendum.entity';
import { ClinicalEntryReassignment } from '../clinical-entries/entities/clinical-entry-reassignment.entity';
import { ImportJob } from '../import-jobs/entities/import-job.entity';
import { CreditorProfile } from '../sepa/entities/creditor-profile.entity';
import { SepaMandate } from '../sepa/entities/sepa-mandate.entity';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      // Runtime app connection: authenticates as otolaryn_app, never the
      // schema-owning role used for migrations.
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.getOrThrow<string>('DB_HOST'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.getOrThrow<string>('DB_APP_USER'),
        password: config.getOrThrow<string>('DB_APP_PASSWORD'),
        database: config.getOrThrow<string>('DB_NAME'),
        entities: [
          Tenant,
          User,
          Patient,
          Appointment,
          ClinicalEntry,
          ClinicalEntryAttachment,
          ClinicalEntryRevision,
          ClinicalEntryAddendum,
          ClinicalEntryReassignment,
          ClinicHour,
          PractitionerHour,
          PractitionerSchedulePeriod,
          ScheduleAbsence,
          AppointmentType,
          InsuranceEntity,
          AntecedenteType,
          PatientAntecedente,
          ImportJob,
          CreditorProfile,
          SepaMandate,
          SigningCertificate,
          ConsentTemplate,
          PatientConsent,
          UserTwoFactor,
          TrustedDevice,
          TwoFactorEvent,
        ],
        synchronize: false,
        migrationsRun: false,
        extra: {
          max: config.get<number>('DB_POOL_MAX', 10),
          // Sin límite, una petición que no consigue conexión se queda
          // esperando para siempre. Mejor un error que se puede reintentar.
          connectionTimeoutMillis: 10_000,
        },
      }),
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
