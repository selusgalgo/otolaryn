import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { clientContext } from '../shared/client-context';
import { RateLimiter } from './sepa-signing.util';

// The public signing endpoints carry no login, so they get a cap per client
// address: 120 requests / 10 minutes covers a person filling the form,
// previewing the PDF and signing a few times over, and nothing like a
// script hammering them. See RateLimiter for why in-memory is enough here.
const limiter = new RateLimiter(120, 10 * 60 * 1000);

// clientContext lives in shared/client-context.ts (also used by login);
// re-exported here for the signing controller.
export { clientContext };

@Injectable()
export class SepaRateLimitGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const { ip } = clientContext(req);
    if (!limiter.allow(ip ?? 'unknown')) {
      throw new HttpException(
        'Demasiadas peticiones. Espera unos minutos e inténtalo de nuevo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
