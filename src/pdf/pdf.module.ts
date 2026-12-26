import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccessLogModule } from '../access-log/access-log.module';
import { AntecedentesModule } from '../antecedentes/antecedentes.module';
import { ClinicalEntriesModule } from '../clinical-entries/clinical-entries.module';
import { ConsentsModule } from '../consents/consents.module';
import { InsuranceModule } from '../insurance/insurance.module';
import { PatientsModule } from '../patients/patients.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { SigningCertificate } from './entities/signing-certificate.entity';
import { PdfController } from './pdf.controller';
import { PdfService } from './pdf.service';
import { PdfSignerService } from './pdf-signer.service';

@Module({
  imports: [
    TenancyModule,
    PatientsModule,
    AntecedentesModule,
    ClinicalEntriesModule,
    InsuranceModule,
    AccessLogModule,
    ConsentsModule,
    TypeOrmModule.forFeature([SigningCertificate]),
  ],
  controllers: [PdfController],
  providers: [PdfService, PdfSignerService],
  // SepaModule renders its mandate through the same configured pdfmake, and
  // seals it with the owner's certificate.
  exports: [PdfService, PdfSignerService],
})
export class PdfModule {}
