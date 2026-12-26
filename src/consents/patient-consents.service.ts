import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { accessUserName } from '../access-log/access-log.service';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import type { Patient } from '../patients/entities/patient.entity';
import { PatientsService } from '../patients/patients.service';
import { TenancyContext } from '../tenancy/tenancy-context';
import {
  allowsRefusal,
  canCollectConsent,
  canReadConsent,
  consentDocumentHash,
  isSignaturePng,
  typedNameMatches,
  type ConsentKind,
} from './consent-rules';
import { ConsentTemplatesService } from './consent-templates.service';
import { SignConsentDto } from './dto/sign-consent.dto';
import { PatientConsent } from './entities/patient-consent.entity';

// Lo que la ficha enseña de cada firma: sin el texto ni la imagen (van en el
// PDF), y con lo que el usuario puede hacer con ella.
export interface PatientConsentSummary {
  id: string;
  // El texto de Configuración del que sale (null si ya no existe): la ficha
  // agrupa las firmas de un mismo documento y sabe cuáles están firmados.
  templateId: string | null;
  kind: ConsentKind;
  title: string;
  templateVersion: number;
  accepted: boolean;
  signerType: PatientConsent['signerType'];
  signerName: string;
  representativeRelation: string | null;
  signatureMethod: PatientConsent['signatureMethod'];
  collectedByName: string;
  signedAt: Date;
  revokedAt: Date | null;
  revokedByName: string | null;
  canRead: boolean;
  canRevoke: boolean;
}

export interface CollectableTemplate {
  id: string;
  kind: ConsentKind;
  title: string;
  body: string;
  version: number;
}

export interface PatientConsentsView {
  consents: PatientConsentSummary[];
  // Los que este usuario puede recoger ahora, con su texto.
  templates: CollectableTemplate[];
  // none: la clínica no tiene cláusula informativa; pending: tiene y este
  // paciente no la ha firmado (o la revocó); signed: firmada y vigente.
  privacyNotice: 'none' | 'pending' | 'signed';
}

@Injectable()
export class PatientConsentsService {
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly patients: PatientsService,
    private readonly templates: ConsentTemplatesService,
  ) {}

  private get repo() {
    return this.tenancy.manager.getRepository(PatientConsent);
  }

  private summary(
    consent: PatientConsent,
    user: CurrentUserPayload,
  ): PatientConsentSummary {
    return {
      id: consent.id,
      templateId: consent.templateId,
      kind: consent.kind,
      title: consent.title,
      templateVersion: consent.templateVersion,
      accepted: consent.accepted,
      signerType: consent.signerType,
      signerName: consent.signerName,
      representativeRelation: consent.representativeRelation,
      signatureMethod: consent.signatureMethod,
      collectedByName: consent.collectedByName,
      signedAt: consent.signedAt,
      revokedAt: consent.revokedAt,
      revokedByName: consent.revokedByName,
      canRead: canReadConsent(consent.kind, user),
      // Una negativa no se revoca: si cambia de opinión, se firma de nuevo.
      canRevoke:
        !consent.revokedAt &&
        consent.accepted &&
        canCollectConsent(consent.kind, user),
    };
  }

  async listForPatient(
    patientId: string,
    user: CurrentUserPayload,
  ): Promise<PatientConsentsView> {
    await this.patients.findOne(patientId);
    // Misma transacción, misma conexión: las consultas van una detrás de otra.
    const consents = await this.repo.find({
      where: { patientId },
      order: { signedAt: 'DESC' },
      select: {
        id: true,
        templateId: true,
        kind: true,
        title: true,
        templateVersion: true,
        accepted: true,
        signerType: true,
        signerName: true,
        representativeRelation: true,
        signatureMethod: true,
        collectedByName: true,
        signedAt: true,
        revokedAt: true,
        revokedByName: true,
      },
    });
    const templates = await this.templates.listActive();
    const hasNotice = templates.some((t) => t.kind === 'informativa');
    const noticeSigned = consents.some(
      (c) => c.kind === 'informativa' && !c.revokedAt,
    );
    return {
      consents: consents.map((c) => this.summary(c, user)),
      templates: templates
        .filter((t) => canCollectConsent(t.kind, user))
        .map(({ id, kind, title, body, version }) => ({
          id,
          kind,
          title,
          body,
          version,
        })),
      privacyNotice: !hasNotice ? 'none' : noticeSigned ? 'signed' : 'pending',
    };
  }

  async sign(
    patientId: string,
    user: CurrentUserPayload,
    dto: SignConsentDto,
  ): Promise<PatientConsentSummary> {
    await this.patients.findOne(patientId);
    const template = await this.templates.findActive(dto.templateId);
    if (!canCollectConsent(template.kind, user)) {
      throw new ForbiddenException(
        'Un consentimiento informado de procedimiento solo lo recoge quien pasa consulta.',
      );
    }
    if (template.version !== dto.templateVersion) {
      throw new ConflictException(
        'El texto ha cambiado mientras se firmaba: vuelve a abrirlo y que quien firma lea la versión nueva.',
      );
    }
    if (!dto.confirmed) {
      throw new BadRequestException(
        'Falta confirmar que quien firma ha leído el documento.',
      );
    }
    if (!dto.accepted && !allowsRefusal(template.kind)) {
      throw new BadRequestException(
        'Este documento no admite «No acepta»: si no lo firma, no lo guardes.',
      );
    }
    const signerName = dto.signerName.trim();
    const relation = dto.representativeRelation?.trim() || null;
    if (dto.signerType === 'representante' && !relation) {
      throw new BadRequestException(
        'Indica qué relación tiene el representante con el paciente.',
      );
    }
    let signaturePng: string | null = null;
    let typedName: string | null = null;
    if (dto.signatureMethod === 'trazo') {
      if (!dto.signaturePng || !isSignaturePng(dto.signaturePng)) {
        throw new BadRequestException(
          'La firma no se ha recogido bien: vuelve a firmar en el recuadro.',
        );
      }
      signaturePng = dto.signaturePng;
    } else {
      if (!dto.typedName || !typedNameMatches(dto.typedName, signerName)) {
        throw new BadRequestException(
          'El nombre escrito tiene que ser el de quien firma.',
        );
      }
      typedName = dto.typedName.trim();
    }

    const consent = await this.repo.save(
      this.repo.create({
        tenantId: this.tenancy.tenantId,
        patientId,
        templateId: template.id,
        kind: template.kind,
        templateVersion: template.version,
        title: template.title,
        body: template.body,
        documentSha256: consentDocumentHash(template.title, template.body),
        accepted: dto.accepted,
        signerType: dto.signerType,
        signerName,
        representativeRelation:
          dto.signerType === 'representante' ? relation : null,
        signatureMethod: dto.signatureMethod,
        signaturePng,
        typedName,
        collectedByUserId: user.userId,
        collectedByName: accessUserName(user),
        signedAt: new Date(),
      }),
    );
    return this.summary(consent, user);
  }

  private async find(id: string): Promise<PatientConsent> {
    const consent = await this.repo.findOne({ where: { id } });
    if (!consent) throw new NotFoundException('Consentimiento no encontrado');
    return consent;
  }

  // La revocación es del paciente: la recoge quien podría recoger la firma.
  // Solo se rellenan las columnas de la revocación (la aplicación no puede
  // cambiar nada más de una firma).
  async revoke(
    id: string,
    user: CurrentUserPayload,
  ): Promise<PatientConsentSummary> {
    const consent = await this.find(id);
    if (!canCollectConsent(consent.kind, user)) {
      throw new ForbiddenException(
        'La revocación de un consentimiento informado la recoge quien pasa consulta.',
      );
    }
    if (consent.revokedAt) {
      throw new ConflictException('Este consentimiento ya estaba revocado.');
    }
    if (!consent.accepted) {
      throw new ConflictException(
        'No aceptó, así que no hay nada que revocar. Si cambia de opinión, se firma de nuevo.',
      );
    }
    const revokedAt = new Date();
    const revokedByName = accessUserName(user);
    await this.repo.update(
      { id },
      { revokedAt, revokedByUserId: user.userId, revokedByName },
    );
    return this.summary(
      {
        ...consent,
        revokedAt,
        revokedByUserId: user.userId,
        revokedByName,
      },
      user,
    );
  }

  // Para el PDF: la firma completa y su paciente.
  async findReadable(
    id: string,
    user: CurrentUserPayload,
  ): Promise<{ consent: PatientConsent; patient: Patient }> {
    const consent = await this.find(id);
    if (!canReadConsent(consent.kind, user)) {
      throw new ForbiddenException(
        'Recepción no puede abrir un consentimiento informado de procedimiento.',
      );
    }
    const patient = await this.patients.findOne(consent.patientId);
    return { consent, patient };
  }
}
