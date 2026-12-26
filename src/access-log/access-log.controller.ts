import {
  Controller,
  Get,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import { AccessLogService } from './access-log.service';
import { ListAccessLogQueryDto } from './list-access-log-query.dto';

// Solo el administrador (pase o no consulta) consulta el registro. No hay
// rutas para cambiarlo ni borrarlo: la aplicación tampoco tiene permiso en la
// base de datos.
@Controller('access-log')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin')
export class AccessLogController {
  constructor(private readonly accessLog: AccessLogService) {}

  @Get()
  list(@Query() query: ListAccessLogQueryDto) {
    return this.accessLog.list(query);
  }
}
