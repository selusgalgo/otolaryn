import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { Repository } from 'typeorm';
import { AuthErrorCode } from './auth-error-codes';
import type { CurrentUserPayload } from './current-user.decorator';
import { enforceDeviceLock } from './device-lock.util';
import { Tenant } from './entities/tenant.entity';
import { User } from './entities/user.entity';
import {
  AttemptLimiter,
  ConcurrencyLimiter,
  retryAfterText,
} from './login-attempts';
import {
  DEFAULT_SESSION_MAX_HOURS,
  isSessionOver,
  sessionEndFrom,
} from './session-limits';

// A precomputed, valid Argon2id hash with no corresponding real password.
// Used to keep login's response time constant whether or not the
// email/username exists — otherwise the early-return on a missing user
// skips argon2.verify entirely, and the resulting timing gap lets an
// attacker enumerate which identifiers have accounts.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=4,t=3$+7KOsF6OrJzYUHGHwPKSDg$wXTqnTYdtvU7Qqlq9bFamlIayO4PfilyqW7ouUuEH60';

// Security audit (30/11/2026): 10 wrong passwords for the same email or
// username within 15 minutes lock that identifier for 15 minutes; 50 from
// the same client address lock the address. A correct password clears the
// identifier's count. Generous enough that a person mistyping never hits
// it, tight enough to stop guessing.
const IDENTIFIER_LIMITS = { maxFailures: 10, windowMs: 15 * 60_000 };
const CLIENT_LIMITS = { maxFailures: 50, windowMs: 15 * 60_000 };
// Each verify takes ~64 MB (m=65536): at most 4 at once.
const MAX_CONCURRENT_VERIFIES = 4;

@Injectable()
export class AuthService {
  private readonly identifierAttempts = new AttemptLimiter(IDENTIFIER_LIMITS);
  private readonly clientAttempts = new AttemptLimiter(CLIENT_LIMITS);
  private readonly verifies = new ConcurrencyLimiter(MAX_CONCURRENT_VERIFIES);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  private sessionMaxHours(): number {
    return Number(
      this.config.get('SESSION_MAX_HOURS', DEFAULT_SESSION_MAX_HOURS),
    );
  }

  async login(
    identifier: string,
    password: string,
    deviceToken?: string,
    clientIp?: string | null,
  ): Promise<{ accessToken: string }> {
    const identifierKey = identifier.trim().toLowerCase();
    const clientKey = clientIp ? `ip:${clientIp}` : null;
    const blockedFor = Math.max(
      this.identifierAttempts.blockedForSeconds(identifierKey),
      clientKey ? this.clientAttempts.blockedForSeconds(clientKey) : 0,
    );
    if (blockedFor > 0) {
      throw new HttpException(
        `Demasiados intentos fallidos. Vuelve a intentarlo en ${retryAfterText(blockedFor)}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // iam.users carries no RLS (see entity comment), so this lookup runs on
    // the plain pooled connection — there is no tenant context yet.
    // Email first, username only as a fallback: each column is unique on its
    // own, but nothing stops one user's username from equalling another
    // user's email — a single OR + getOne() would then pick either row
    // depending on the query plan, and the email owner's correct password
    // could fail against the other row's hash.
    const user =
      (await this.users
        .createQueryBuilder('u')
        .where('lower(u.email) = lower(:identifier)', { identifier })
        .getOne()) ??
      (await this.users
        .createQueryBuilder('u')
        .where('lower(u.username) = lower(:identifier)', { identifier })
        .getOne());

    // Always run argon2.verify, even for a nonexistent user, against the
    // dummy hash — so "no such user" and "wrong password" take the same
    // amount of time.
    const passwordMatches = await this.verifies.run(() =>
      argon2.verify(user?.passwordHash ?? DUMMY_PASSWORD_HASH, password),
    );

    if (!user || !passwordMatches) {
      this.identifierAttempts.registerFailure(identifierKey);
      if (clientKey) this.clientAttempts.registerFailure(clientKey);
      throw new UnauthorizedException('Credenciales no válidas');
    }
    this.identifierAttempts.reset(identifierKey);
    const demoOnlyTenant = this.config.get<string>(
      'MEDERI_DEMO_ONLY_TENANT_ID',
    );
    if (demoOnlyTenant && user.tenantId !== demoOnlyTenant) {
      throw new UnauthorizedException('Credenciales no válidas');
    }

    // Checked only after confirming the password is actually correct —
    // same timing-safety intent as the dummy-hash verify above, applied
    // one step further: a wrong-password guess always gets the same
    // generic error regardless of whether the account happens to be
    // deactivated, so failed attempts can't be used to probe who still
    // works at the clinic.
    if (!user.active) {
      throw new UnauthorizedException(
        'Esta cuenta ha sido desactivada. Contacta con el administrador de la clínica.',
      );
    }

    // tenantId is null only for superadmin, which is never 'profesional' —
    // enforceDeviceLock is a no-op for every other role anyway, but guard
    // explicitly rather than risk a lookup on a null id.
    if (user.tenantId) {
      const tenant = await this.tenants.findOne({
        where: { id: user.tenantId },
      });
      if (tenant) {
        await enforceDeviceLock(tenant, user.role, deviceToken);
      }
    }

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      tenant_id: user.tenantId,
      role: user.role,
      first_name: user.firstName,
      last_name: user.lastName,
      session_end: sessionEndFrom(
        Math.floor(Date.now() / 1000),
        this.sessionMaxHours(),
      ),
    });

    return { accessToken };
  }

  // Renueva el token de una sesión en curso (sin pedir la contraseña) para
  // que quien está trabajando no se quede fuera a la hora. Solo se llega
  // aquí con un JWT válido: JwtStrategy ya comprobó firma, caducidad, cuenta
  // activa y dispositivo, así que desactivar a alguien o revocar el
  // dispositivo también corta las renovaciones. Rol y nombres salen de la
  // fila fresca, no del token viejo. `session_end` se conserva tal cual:
  // renovar no alarga el techo absoluto.
  async refresh(
    current: CurrentUserPayload,
    nowSec: number = Math.floor(Date.now() / 1000),
  ): Promise<{ accessToken: string }> {
    if (isSessionOver(current.sessionEnd, nowSec)) {
      throw new UnauthorizedException({
        statusCode: 401,
        message: 'Unauthorized',
        error: 'Unauthorized',
        code: AuthErrorCode.SessionExpired,
      });
    }
    const accessToken = await this.jwt.signAsync({
      sub: current.userId,
      tenant_id: current.tenantId,
      role: current.role,
      first_name: current.firstName,
      last_name: current.lastName,
      session_end: current.sessionEnd,
    });
    return { accessToken };
  }
}
