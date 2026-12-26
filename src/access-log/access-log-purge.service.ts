import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { acquireTenantSharedTransactionLock } from '../tenancy/tenant-operation-lock';

const FIRST_RUN_DELAY_MS = 5 * 60_000;
const RUN_EVERY_MS = 24 * 60 * 60 * 1000;

// Una vez al día borra del registro de accesos lo que tiene más de 5 años.
// La aplicación no tiene DELETE sobre la tabla: lo hace la función
// purge_expired_access_log(), que solo borra por antigüedad. access_log tiene
// RLS por clínica, así que se recorre cada clínica fijando su contexto, como
// ClinicalEntryDraftsPurgeService.
@Injectable()
export class AccessLogPurgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AccessLogPurgeService.name);
  private first?: NodeJS.Timeout;
  private timer?: NodeJS.Timeout;

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    const run = () =>
      this.purgeExpired().catch((err: unknown) =>
        this.logger.error(
          `No se pudo purgar el registro de accesos: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
    this.first = setTimeout(() => void run(), FIRST_RUN_DELAY_MS);
    this.timer = setInterval(() => void run(), RUN_EVERY_MS);
    this.first.unref();
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearTimeout(this.first);
    clearInterval(this.timer);
  }

  async purgeExpired(): Promise<number> {
    const tenants = await this.dataSource.query<{ id: string }[]>(
      `SELECT id FROM iam.tenants`,
    );
    let deleted = 0;
    for (const { id } of tenants) {
      const queryRunner = this.dataSource.createQueryRunner();
      try {
        await queryRunner.connect();
        await queryRunner.startTransaction();
        await acquireTenantSharedTransactionLock(queryRunner, id);
        await queryRunner.query(
          `SELECT set_config('app.tenant_id', $1, true)`,
          [id],
        );
        const [{ purged }] = (await queryRunner.query(
          `SELECT public.purge_expired_access_log() AS purged`,
        )) as { purged: number }[];
        await queryRunner.commitTransaction();
        deleted += purged;
      } catch (err) {
        await queryRunner.rollbackTransaction().catch(() => undefined);
        throw err;
      } finally {
        await queryRunner.release();
      }
    }
    if (deleted > 0) {
      this.logger.log(`Accesos de hace más de 5 años borrados: ${deleted}`);
    }
    return deleted;
  }
}
