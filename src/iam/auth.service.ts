import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { createHmac } from 'node:crypto';
import { Repository } from 'typeorm';
import { AuthErrorCode } from './auth-error-codes';
import type { CurrentUserPayload } from './current-user.decorator';
import { enforceDeviceLock } from './device-lock.util';
import { loginThrottle } from './login-throttle';
import { Tenant } from './entities/tenant.entity';
import { User } from './entities/user.entity';
import {
  DEFAULT_SESSION_MAX_HOURS,
  isSessionOver,
  sessionEndFrom,
} from './session-limits';
import { TwoFactorService } from './two-factor/two-factor.service';

// Entre la contraseña y el código.
const CHALLENGE_MINUTES = 10;

// La contraseña es correcta pero falta el código: `challenge` lo demuestra al
// enviarlo, sin volver a pedir la contraseña.
export type LoginResult =
  { accessToken: string } | { twoFactorRequired: true; challenge: string };

interface ChallengePayload {
  sub: string;
  tv: number;
}

// A precomputed, valid Argon2id hash with no corresponding real password.
// Used to keep login's response time constant whether or not the
// email/username exists — otherwise the early-return on a missing user
// skips argon2.verify entirely, and the resulting timing gap lets an
// attacker enumerate which identifiers have accounts.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=4,t=3$+7KOsF6OrJzYUHGHwPKSDg$wXTqnTYdtvU7Qqlq9bFamlIayO4PfilyqW7ouUuEH60';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  // Otra clave, no JWT_SECRET: así el resguardo de la contraseña no sirve como
  // token de sesión, que se saltaría el código (ver JwtStrategy).
  private challengeSecret(): string {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
      .update('two-factor-challenge-v1')
      .digest('hex');
  }

  private sessionMaxHours(): number {
    return Number(
      this.config.get('SESSION_MAX_HOURS', DEFAULT_SESSION_MAX_HOURS),
    );
  }

  async login(
    identifier: string,
    password: string,
    deviceToken?: string,
    clientIp: string | null = null,
    trustedDeviceToken?: string,
  ): Promise<LoginResult> {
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
    // loginThrottle blocks an account or address after repeated failures
    // and caps how many argon2 checks run at once (see login-throttle.ts).
    const passwordMatches = await loginThrottle.attempt(
      identifier,
      clientIp,
      () => argon2.verify(user?.passwordHash ?? DUMMY_PASSWORD_HASH, password),
    );

    if (!user || !passwordMatches) {
      throw new UnauthorizedException('Credenciales no válidas');
    }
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

    if (
      (await this.twoFactor.isEnabled(user.id)) &&
      !(await this.twoFactor.isTrustedDevice(user, trustedDeviceToken))
    ) {
      const payload: ChallengePayload = {
        sub: user.id,
        tv: user.tokenVersion ?? 0,
      };
      return {
        twoFactorRequired: true,
        challenge: await this.jwt.signAsync(payload, {
          secret: this.challengeSecret(),
          expiresIn: `${CHALLENGE_MINUTES}m`,
        }),
      };
    }

    return this.openSession(user);
  }

  // Segundo paso: el código de la app o uno de recuperación.
  async verifyTwoFactor(
    challenge: string,
    code: string,
    rememberDevice = false,
  ): Promise<{ accessToken: string; trustedDeviceToken?: string }> {
    const payload = await this.jwt
      .verifyAsync<ChallengePayload>(challenge, {
        secret: this.challengeSecret(),
        algorithms: ['HS256'],
      })
      .catch(() => null);
    const user = payload
      ? await this.users.findOne({ where: { id: payload.sub } })
      : null;
    // Desactivar la cuenta o cambiar la contraseña entremedias también anula
    // el resguardo.
    if (
      !payload ||
      !user?.active ||
      (user.tokenVersion ?? 0) !== payload.tv ||
      !(await this.twoFactor.isEnabled(user.id))
    ) {
      throw new UnauthorizedException({
        statusCode: 401,
        message: 'Ha pasado demasiado tiempo. Vuelve a escribir tu contraseña.',
        error: 'Unauthorized',
        code: AuthErrorCode.TwoFactorChallengeExpired,
      });
    }
    await this.twoFactor.verify(user, code);
    const session = await this.openSession(user);
    return rememberDevice
      ? {
          ...session,
          trustedDeviceToken: await this.twoFactor.trustDevice(user),
        }
      : session;
  }

  private async openSession(user: User): Promise<{ accessToken: string }> {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      tenant_id: user.tenantId,
      role: user.role,
      first_name: user.firstName,
      last_name: user.lastName,
      tv: user.tokenVersion,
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
      tv: current.tokenVersion ?? 0,
      session_end: current.sessionEnd,
    });
    return { accessToken };
  }
}
