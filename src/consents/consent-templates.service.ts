import { Injectable, NotFoundException } from '@nestjs/common';
import { IsNull } from 'typeorm';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { TenancyContext } from '../tenancy/tenancy-context';
import { CONSENT_KINDS } from './consent-rules';
import {
  CreateConsentTemplateDto,
  UpdateConsentTemplateDto,
} from './dto/consent-template.dto';
import { ConsentTemplate } from './entities/consent-template.entity';

// Los textos que escribe la clínica (Configuración → Consentimientos). Cambiar
// el título o el texto sube la versión; las firmas ya recogidas conservan su
// propia copia, así que nunca cambia lo que alguien firmó.
@Injectable()
export class ConsentTemplatesService {
  constructor(private readonly tenancy: TenancyContext) {}

  private get repo() {
    return this.tenancy.manager.getRepository(ConsentTemplate);
  }

  // Los vigentes, por tipo (en el orden de CONSENT_KINDS) y título.
  async listActive(): Promise<ConsentTemplate[]> {
    const templates = await this.repo.find({
      where: { archivedAt: IsNull() },
      order: { title: 'ASC' },
    });
    return templates.sort(
      (a, b) => CONSENT_KINDS.indexOf(a.kind) - CONSENT_KINDS.indexOf(b.kind),
    );
  }

  async findActive(id: string): Promise<ConsentTemplate> {
    const template = await this.repo.findOne({
      where: { id, archivedAt: IsNull() },
    });
    if (!template) {
      throw new NotFoundException(
        'Ese documento ya no está disponible: vuelve a abrir la lista.',
      );
    }
    return template;
  }

  create(
    user: CurrentUserPayload,
    dto: CreateConsentTemplateDto,
  ): Promise<ConsentTemplate> {
    return this.repo.save(
      this.repo.create({
        tenantId: this.tenancy.tenantId,
        kind: dto.kind,
        title: dto.title.trim(),
        body: dto.body.trim(),
        version: 1,
        updatedByUserId: user.userId,
      }),
    );
  }

  async update(
    user: CurrentUserPayload,
    id: string,
    dto: UpdateConsentTemplateDto,
  ): Promise<ConsentTemplate> {
    const template = await this.findActive(id);
    const title = dto.title?.trim() ?? template.title;
    const body = dto.body?.trim() ?? template.body;
    if (title === template.title && body === template.body) return template;
    template.title = title;
    template.body = body;
    template.version += 1;
    template.updatedByUserId = user.userId;
    return this.repo.save(template);
  }

  // Quitar: deja de ofrecerse para firmar. No se borra, para que las firmas
  // sigan enlazadas a su documento.
  async archive(id: string): Promise<void> {
    const template = await this.findActive(id);
    template.archivedAt = new Date();
    await this.repo.save(template);
  }
}
