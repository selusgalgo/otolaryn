import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module';
import { AccessLogController } from './access-log.controller';
import { AccessLogPurgeService } from './access-log-purge.service';
import { AccessLogService } from './access-log.service';

@Module({
  imports: [TenancyModule],
  controllers: [AccessLogController],
  providers: [AccessLogService, AccessLogPurgeService],
  exports: [AccessLogService],
})
export class AccessLogModule {}
