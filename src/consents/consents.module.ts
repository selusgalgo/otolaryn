import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { ConsentTemplatesController } from './consent-templates.controller';
import { ConsentTemplatesService } from './consent-templates.service';
import { PatientConsentsController } from './patient-consents.controller';
import { PatientConsentsService } from './patient-consents.service';

@Module({
  imports: [TenancyModule, PatientsModule],
  controllers: [ConsentTemplatesController, PatientConsentsController],
  providers: [ConsentTemplatesService, PatientConsentsService],
  // PdfModule genera el PDF de cada firma.
  exports: [PatientConsentsService],
})
export class ConsentsModule {}
