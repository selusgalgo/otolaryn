import { HttpStatus, Injectable, NestMiddleware } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NextFunction, Request, Response } from 'express';
import { blockingNotice } from './maintenance-state';
import { MaintenanceService } from './maintenance.service';

export const MAINTENANCE_ERROR_CODE = 'MAINTENANCE';

interface TokenClaims {
  role?: unknown;
  tenant_id?: unknown;
}

// Corre antes que los guards y no toca la base de datos, así que también
// protege si PostgreSQL no responde. Para saber la clínica y el rol verifica
// la firma del JWT (sin consultar si la sesión sigue viva: de eso se encargan
// JwtAuthGuard y JwtStrategy después). Un token falso o caducado cuenta como
// petición anónima, que solo se libra de las restricciones por clínica, nunca
// de las generales.
@Injectable()
export class MaintenanceMiddleware implements NestMiddleware {
  constructor(
    private readonly maintenance: MaintenanceService,
    private readonly jwt: JwtService,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const claims = this.claims(req);
    const notice = blockingNotice(this.maintenance.state(), {
      method: req.method,
      path: (req.originalUrl || req.url).split('?')[0] || '/',
      role: typeof claims?.role === 'string' ? claims.role : null,
      tenantId: typeof claims?.tenant_id === 'string' ? claims.tenant_id : null,
    });
    if (!notice) {
      next();
      return;
    }
    res
      .status(HttpStatus.SERVICE_UNAVAILABLE)
      .setHeader('Retry-After', '60')
      .setHeader('Cache-Control', 'no-store')
      .json({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        code: MAINTENANCE_ERROR_CODE,
        message:
          notice.mode === 'read_only'
            ? `${notice.title}. Mientras dure, la aplicación está en modo solo consulta y no se pueden guardar cambios.`
            : notice.message,
        maintenance: notice,
      });
  }

  private claims(req: Request): TokenClaims | null {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    try {
      return this.jwt.verify<TokenClaims>(header.slice(7), {
        algorithms: ['HS256'],
      });
    } catch {
      return null;
    }
  }
}
