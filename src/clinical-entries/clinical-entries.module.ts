import { Module } from '@nestjs/common';
import { AccessLogModule } from '../access-log/access-log.module';
import { ImportJobsModule } from '../import-jobs/import-jobs.module';
import { InsuranceModule } from '../insurance/insurance.module';
import { PatientsModule } from '../patients/patients.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { ClinicalEntriesController } from './clinical-entries.controller';
import { ClinicalEntriesService } from './clinical-entries.service';
import { AttachmentStorageModule } from '../attachments/attachment-storage.module';
import { ClinicalEntryAttachmentsController } from './clinical-entry-attachments.controller';
import { ClinicalEntryAttachmentsService } from './clinical-entry-attachments.service';
import { ClinicalEntryDraftsController } from './clinical-entry-drafts.controller';
import { ClinicalEntryDraftsPurgeService } from './clinical-entry-drafts-purge.service';
import { ClinicalEntryDraftsService } from './clinical-entry-drafts.service';
import { ClinicalEntryPractitionerService } from './clinical-entry-practitioner.service';
import { ClinicalEntrySigningService } from './clinical-entry-signing.service';
import { ClinicalEntryAddendaService } from './clinical-entry-addenda.service';

@Module({
  // InsuranceModule for the Consultas importer's aseguradora
  // get-or-create — same reason PatientsModule imports it.
  imports: [
    TenancyModule,
    PatientsModule,
    InsuranceModule,
    ImportJobsModule,
    AttachmentStorageModule,
    AccessLogModule,
  ],
  controllers: [
    ClinicalEntriesController,
    ClinicalEntryDraftsController,
    ClinicalEntryAttachmentsController,
  ],
  providers: [
    ClinicalEntriesService,
    ClinicalEntryDraftsService,
    ClinicalEntryDraftsPurgeService,
    ClinicalEntryAttachmentsService,
    ClinicalEntryPractitionerService,
    ClinicalEntrySigningService,
    ClinicalEntryAddendaService,
  ],
  exports: [ClinicalEntriesService, ClinicalEntryDraftsPurgeService],
})
export class ClinicalEntriesModule {}
