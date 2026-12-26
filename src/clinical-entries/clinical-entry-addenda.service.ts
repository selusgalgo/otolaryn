import { ConflictException, Injectable } from '@nestjs/common';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { TenancyContext } from '../tenancy/tenancy-context';
import { ClinicalEntriesService } from './clinical-entries.service';
import { isClosedEntry } from './clinical-entry-draft.util';
import { CreateClinicalEntryAddendumDto } from './dto/create-clinical-entry-addendum.dto';
import { ClinicalEntryAddendum } from './entities/clinical-entry-addendum.entity';

type Author = Pick<
  CurrentUserPayload,
  'userId' | 'role' | 'firstName' | 'lastName'
>;

// Adendas: la única forma de cambiar una consulta cerrada (firmada o anterior
// a la firma). Las añaden profesionales y administradores (decisión de la
// clínica), cada una con su autor, fecha y motivo; no se editan ni se borran.
// Recepción no: el controlador solo deja pasar a admin y profesional.
@Injectable()
export class ClinicalEntryAddendaService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly entries: ClinicalEntriesService,
  ) {}

  private get repo() {
    return this.tenancyContext.manager.getRepository(ClinicalEntryAddendum);
  }

  async list(
    entryId: string,
    viewer: Author,
  ): Promise<ClinicalEntryAddendum[]> {
    await this.entries.findOneVisibleTo(entryId, viewer);
    return this.repo.find({
      where: { clinicalEntryId: entryId },
      order: { createdAt: 'ASC' },
    });
  }

  async create(
    entryId: string,
    author: Author,
    dto: CreateClinicalEntryAddendumDto,
  ): Promise<ClinicalEntryAddendum> {
    const entry = await this.entries.findOneVisibleTo(entryId, author);
    if (!isClosedEntry(entry)) {
      throw new ConflictException(
        'Es un borrador: se cambia directamente, sin adenda',
      );
    }
    return this.repo.save(
      this.repo.create({
        tenantId: entry.tenantId,
        clinicalEntryId: entry.id,
        authorUserId: author.userId,
        authorName:
          `${author.firstName} ${author.lastName}`.trim() || 'Desconocido',
        reason: dto.reason,
        content: dto.content,
      }),
    );
  }
}
