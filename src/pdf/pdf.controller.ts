import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { AccessLogService } from '../access-log/access-log.service';
import { AntecedentesService } from '../antecedentes/antecedentes.service';
import { ClinicalEntriesService } from '../clinical-entries/clinical-entries.service';
import { PatientConsentsService } from '../consents/patient-consents.service';
import { Tenant } from '../iam/entities/tenant.entity';
import { User } from '../iam/entities/user.entity';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { InsuranceService } from '../insurance/insurance.service';
import { PatientsService } from '../patients/patients.service';
import { TenancyContext } from '../tenancy/tenancy-context';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import type { ClinicProfileData } from './clinic-header.util';
import { buildConsentPdf, consentPdfFilename } from './consent-pdf.util';
import {
  buildPatientRecordPdf,
  parsePatientRecordSections,
} from './patient-record-pdf.util';
import { PdfService } from './pdf.service';
import { buildReportPdf } from './report-pdf.util';
import { buildTreatmentPdf } from './treatment-pdf.util';

// recepcion included: printing a tratamiento or an informe for someone at the
// front desk is a normal ask (e.g. a patient who lost their receta). Its ficha
// PDF leaves out Consultas and Antecedentes, the same content it can't read on
// screen — see parsePatientRecordSections.
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin', 'profesional', 'recepcion')
export class PdfController {
  constructor(
    private readonly pdf: PdfService,
    private readonly patients: PatientsService,
    private readonly antecedentes: AntecedentesService,
    private readonly clinicalEntries: ClinicalEntriesService,
    private readonly insurance: InsuranceService,
    private readonly tenancyContext: TenancyContext,
    private readonly accessLog: AccessLogService,
    private readonly consents: PatientConsentsService,
  ) {}

  // iam.tenants e iam.users no tienen RLS: se filtran siempre por la clínica
  // de la petición. Van por la conexión que la petición ya retiene y no con
  // @InjectRepository, que pediría otra.

  private async currentTenant(): Promise<Tenant> {
    return this.tenancyContext.manager.findOneOrFail(Tenant, {
      where: { id: this.tenancyContext.tenantId },
    });
  }

  private clinicProfile(tenant: Tenant): ClinicProfileData {
    return {
      name: tenant.name,
      tagline: tenant.tagline,
      address: tenant.address,
      phone: tenant.phone,
      taxId: tenant.taxId,
      email: tenant.email,
      website: tenant.website,
      healthRegistryNumber: tenant.healthRegistryNumber,
      logo: tenant.logo,
    };
  }

  @Get('patients/:id/pdf')
  async patientRecordPdf(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
    // Bloques elegidos en el diálogo de "Imprimir" (lista separada por
    // comas). Sin él, la ficha completa.
    @Query('sections') sectionsParam?: string,
  ): Promise<StreamableFile> {
    const sections = parsePatientRecordSections(sectionsParam, user.role);
    // No "own patients" narrowing — same access as ClinicalEntriesController/
    // AntecedentesController already give admin/profesional on this
    // patient's clinical content.
    const patient = await this.patients.findOne(id);

    const [tenant, types, marked, entries, insuranceEntities, links] =
      await Promise.all([
        this.currentTenant(),
        this.antecedentes.findAllTypes(),
        this.antecedentes.findForPatient(id),
        this.clinicalEntries.findAllForPatientUnpaged(id),
        this.insurance.findAll(),
        this.patients.findHolderLinks(patient),
      ]);

    const typeById = new Map(types.map((t) => [t.id, t]));
    const toMarkedAntecedente = (m: (typeof marked)[number]) => {
      const type = typeById.get(m.antecedenteTypeId);
      return {
        name: type?.name ?? 'Antecedente',
        detalle: m.detalle,
        category: type?.category,
      };
    };
    const resolved = marked.map(toMarkedAntecedente);

    const insuranceName =
      insuranceEntities.find((e) => e.id === patient.insuranceEntityId)?.name ??
      null;

    const buffer = await this.pdf.render(
      buildPatientRecordPdf({
        clinic: this.clinicProfile(tenant),
        consultationTemplate: tenant.consultationTemplate,
        consultationFields: tenant.consultationFields,
        holder: links.holder,
        patient,
        insuranceName,
        personalAntecedentes: resolved.filter((a) => a.category === 'personal'),
        familiarAntecedentes: resolved.filter((a) => a.category === 'familiar'),
        entries,
        sections,
      }),
    );
    await this.accessLog.record(user, {
      action: 'pdf',
      detail: 'ficha',
      patientId: id,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="ficha-${patient.legacyId ?? patient.id}.pdf"`,
    });
    return new StreamableFile(buffer);
  }

  @Get('clinical-entries/:id/treatment-pdf')
  async treatmentPdf(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const entry = await this.clinicalEntries.findOne(id);
    if (entry.status === 'borrador') {
      throw new BadRequestException(
        'Un borrador no se puede imprimir: fírmalo primero.',
      );
    }
    if (!entry.treatment) {
      throw new NotFoundException(
        'Esta consulta no tiene tratamiento indicado',
      );
    }
    const patient = await this.patients.findOne(entry.patientId);

    const buffer = await this.pdf.render(buildTreatmentPdf({ patient, entry }));
    await this.accessLog.record(user, {
      action: 'pdf',
      detail: 'tratamiento',
      patientId: entry.patientId,
      clinicalEntryId: entry.id,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="tratamiento-${patient.legacyId ?? patient.id}.pdf"`,
    });
    return new StreamableFile(buffer);
  }

  // Informe médico (campo Informe, plantilla de cirugía) — same access and
  // same "no drafts, nothing to print without content" rules as the
  // Tratamiento slip above.
  @Get('clinical-entries/:id/report-pdf')
  async reportPdf(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const entry = await this.clinicalEntries.findOne(id);
    if (entry.status === 'borrador') {
      throw new BadRequestException(
        'Un borrador no se puede imprimir: fírmalo primero.',
      );
    }
    if (!entry.report) {
      throw new NotFoundException('Esta consulta no tiene informe redactado');
    }
    // Firma el informe el profesional responsable de la consulta, no quien la
    // escribió (ver ClinicalEntryPractitioner1739400000000).
    const [patient, tenant, author, insuranceEntities] = await Promise.all([
      this.patients.findOne(entry.patientId),
      this.currentTenant(),
      this.tenancyContext.manager.findOne(User, {
        where: {
          id: entry.practitionerUserId ?? entry.authorUserId,
          tenantId: this.tenancyContext.tenantId,
        },
      }),
      this.insurance.findAll(),
    ]);
    const insuranceName =
      insuranceEntities.find((e) => e.id === patient.insuranceEntityId)?.name ??
      null;
    const authorName = author
      ? `${author.honorific} ${author.firstName} ${author.lastName}`.trim()
      : null;

    const buffer = await this.pdf.render(
      buildReportPdf({
        clinic: this.clinicProfile(tenant),
        patient,
        entry,
        insuranceName,
        authorName,
      }),
    );
    await this.accessLog.record(user, {
      action: 'pdf',
      detail: 'informe',
      patientId: entry.patientId,
      clinicalEntryId: entry.id,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="informe-${patient.legacyId ?? patient.id}.pdf"`,
    });
    return new StreamableFile(buffer);
  }

  // El documento firmado, tal como se firmó. Recepción no abre el de un
  // procedimiento (PatientConsentsService.findReadable).
  @Get('patient-consents/:id/pdf')
  async consentPdf(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { consent, patient } = await this.consents.findReadable(id, user);
    const tenant = await this.currentTenant();
    const buffer = await this.pdf.render(
      buildConsentPdf({ clinic: this.clinicProfile(tenant), patient, consent }),
    );
    await this.accessLog.record(user, {
      action: 'pdf',
      detail: 'consentimiento',
      patientId: patient.id,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${consentPdfFilename(patient, consent)}"`,
    });
    return new StreamableFile(buffer);
  }
}
