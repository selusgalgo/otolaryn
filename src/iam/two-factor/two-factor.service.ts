import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource, EntityManager, In, IsNull, Not } from 'typeorm';
import {
  decryptSecret,
  deriveSecretBoxKey,
  encryptSecret,
} from '../../pdf/secret-box.util';
import type { CurrentUserPayload } from '../current-user.decorator';
import { TrustedDevice } from '../entities/trusted-device.entity';
import {
  TwoFactorEvent,
  type TwoFactorEventType,
} from '../entities/two-factor-event.entity';
import { User } from '../entities/user.entity';
import { UserTwoFactor } from '../entities/user-two-factor.entity';
import { FailureCounter, loginThrottle } from '../login-throttle';
import { newRecoveryCodes, recoveryCodeHash } from './recovery-codes.util';
import { matchTotp, newTotpSecret, otpauthUri, toBase32 } from './totp.util';

const SECRET_PURPOSE = 'iam.user_two_factor.secret';
const TRUSTED_DEVICE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const WRONG_CODE =
  'El código no es correcto. Escribe el que muestra ahora la aplicación.';

// Quien llega a escribir un código ya sabe la contraseña, así que aquí se
// permiten muchos menos fallos que en ella: 5 cada 15 minutos y 20 al día.
const shortTerm = new FailureCounter(5, 15 * 60 * 1000);
const daily = new FailureCounter(20, DAY_MS);

type TwoFactorUser = Pick<User, 'id' | 'tokenVersion'>;

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: Date | null;
  recoveryCodesLeft: number;
  trustedDevices: number;
}

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const fullName = (user: { firstName: string; lastName: string }) =>
  `${user.firstName} ${user.lastName}`.trim();

@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger(TwoFactorService.name);
  private readonly key: Buffer;

  constructor(
    private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    this.key = deriveSecretBoxKey(config.getOrThrow<string>('JWT_SECRET'));
  }

  private get manager(): EntityManager {
    return this.dataSource.manager;
  }

  // --- Al entrar -----------------------------------------------------------

  async isEnabled(userId: string): Promise<boolean> {
    return this.manager.existsBy(UserTwoFactor, {
      userId,
      enabledAt: Not(IsNull()),
    });
  }

  async enabledAmong(
    userIds: string[],
    manager: EntityManager = this.manager,
  ): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await manager.find(UserTwoFactor, {
      select: { userId: true },
      where: { userId: In(userIds), enabledAt: Not(IsNull()) },
    });
    return new Set(rows.map((row) => row.userId));
  }

  async isTrustedDevice(
    user: TwoFactorUser,
    token: string | undefined,
  ): Promise<boolean> {
    if (!token) return false;
    const device = await this.manager.findOneBy(TrustedDevice, {
      tokenHash: sha256(token),
      userId: user.id,
      tokenVersion: user.tokenVersion ?? 0,
    });
    return device !== null && device.expiresAt.getTime() > Date.now();
  }

  async trustDevice(user: TwoFactorUser): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.manager.query(
      `DELETE FROM iam.trusted_devices
        WHERE user_id = $1 AND (expires_at <= now() OR token_version <> $2)`,
      [user.id, user.tokenVersion ?? 0],
    );
    await this.manager.insert(TrustedDevice, {
      userId: user.id,
      tokenHash: sha256(token),
      tokenVersion: user.tokenVersion ?? 0,
      expiresAt: new Date(Date.now() + TRUSTED_DEVICE_DAYS * DAY_MS),
    });
    return token;
  }

  // El código de la app o, si no se tiene el móvil, uno de recuperación. Lanza
  // si no vale; si vale, queda gastado.
  async verify(
    user: TwoFactorUser & Pick<User, 'tenantId' | 'firstName' | 'lastName'>,
    code: string,
  ): Promise<void> {
    await this.limited(user, async () => {
      const row = await this.enabledRow(user.id);
      const typed = code.replace(/\s/g, '');
      if (/^\d{6}$/.test(typed)) return this.consumeTotp(row, typed);
      const hash = recoveryCodeHash(user.id, code);
      const used = await this.manager.query<[unknown[], number]>(
        `UPDATE iam.user_two_factor
            SET recovery_code_hashes = array_remove(recovery_code_hashes, $2)
          WHERE user_id = $1 AND enabled_at IS NOT NULL
            AND $2 = ANY(recovery_code_hashes)`,
        [user.id, hash],
      );
      if (used[1] !== 1) return false;
      await this.record(this.manager, 'recovery_code_used', user, user);
      return true;
    });
  }

  // --- Mi cuenta -----------------------------------------------------------

  async status(userId: string): Promise<TwoFactorStatus> {
    const row = await this.manager.findOneBy(UserTwoFactor, { userId });
    if (!row?.enabledAt) {
      return {
        enabled: false,
        enabledAt: null,
        recoveryCodesLeft: 0,
        trustedDevices: 0,
      };
    }
    const user = await this.findUser(userId);
    const [{ count }] = await this.manager.query<{ count: number }[]>(
      `SELECT COUNT(*)::int AS count FROM iam.trusted_devices
        WHERE user_id = $1 AND token_version = $2 AND expires_at > now()`,
      [userId, user.tokenVersion ?? 0],
    );
    return {
      enabled: true,
      enabledAt: row.enabledAt,
      recoveryCodesLeft: row.recoveryCodeHashes.length,
      trustedDevices: count,
    };
  }

  // Pide la contraseña: con una sesión abierta y olvidada en un ordenador,
  // cualquiera podría poner su propio móvil y dejar fuera a su dueño.
  async startSetup(
    userId: string,
    password: string,
  ): Promise<{ secret: string; otpauthUri: string }> {
    const user = await this.findUser(userId);
    await this.checkPassword(user, password);
    const secret = newTotpSecret();
    const saved = await this.manager.query<{ user_id: string }[]>(
      `INSERT INTO iam.user_two_factor (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE
         SET secret = EXCLUDED.secret, last_used_step = 0, created_at = now()
         WHERE user_two_factor.enabled_at IS NULL
       RETURNING user_id`,
      [userId, encryptSecret(secret, this.key, this.purpose(userId))],
    );
    if (saved.length === 0) {
      throw new ConflictException(
        'La verificación en dos pasos ya está activada',
      );
    }
    return {
      secret: toBase32(secret),
      otpauthUri: otpauthUri(secret, user.email),
    };
  }

  // Cierra las demás sesiones (token_version): si alguien estaba dentro con la
  // contraseña, se queda fuera.
  async enable(
    userId: string,
    code: string,
  ): Promise<{ tokenVersion: number; recoveryCodes: string[] }> {
    const user = await this.findUser(userId);
    const recoveryCodes = newRecoveryCodes();
    await this.limited(user, async () => {
      const row = await this.manager.findOneBy(UserTwoFactor, { userId });
      if (!row || row.enabledAt) {
        throw new ConflictException(
          'Vuelve a empezar la activación de la verificación en dos pasos',
        );
      }
      const step = matchTotp(this.decrypt(row), code.replace(/\s/g, ''));
      if (step === null) return false;
      await this.dataSource.transaction(async (manager) => {
        const result = await manager.update(
          UserTwoFactor,
          { userId, enabledAt: IsNull(), secret: row.secret },
          {
            enabledAt: new Date(),
            lastUsedStep: String(step),
            recoveryCodeHashes: this.hashes(userId, recoveryCodes),
          },
        );
        if (!result.affected) {
          throw new ConflictException(
            'Vuelve a empezar la activación de la verificación en dos pasos',
          );
        }
        await manager.increment(User, { id: userId }, 'tokenVersion', 1);
        await this.record(manager, 'enabled', user, user);
      });
      return true;
    });
    const { tokenVersion } = await this.findUser(userId);
    return { tokenVersion, recoveryCodes };
  }

  async renewRecoveryCodes(userId: string, code: string): Promise<string[]> {
    const user = await this.findUser(userId);
    await this.verify(user, code);
    const recoveryCodes = newRecoveryCodes();
    await this.dataSource.transaction(async (manager) => {
      await manager.update(
        UserTwoFactor,
        { userId },
        { recoveryCodeHashes: this.hashes(userId, recoveryCodes) },
      );
      await this.record(manager, 'recovery_codes_renewed', user, user);
    });
    return recoveryCodes;
  }

  async disable(userId: string, password: string, code: string): Promise<void> {
    const user = await this.findUser(userId);
    await this.checkPassword(user, password);
    await this.verify(user, code);
    await this.dataSource.transaction(async (manager) => {
      await this.remove(manager, userId);
      await this.record(manager, 'disabled', user, user);
    });
  }

  async forgetDevices(userId: string): Promise<void> {
    await this.manager.delete(TrustedDevice, { userId });
  }

  // --- Administración ------------------------------------------------------

  // Para quien ha perdido el móvil y los códigos: vuelve a entrar solo con la
  // contraseña. Quien llama ya ha comprobado que `user` es de su clínica. No
  // sirve para uno mismo: con una sesión robada se saltaría el código.
  async reset(
    manager: EntityManager,
    user: User,
    actor: CurrentUserPayload,
  ): Promise<void> {
    if (user.id === actor.userId) {
      throw new BadRequestException(
        'Desactiva la tuya desde «Mi cuenta», con tu contraseña y un código',
      );
    }
    const removed = await this.remove(manager, user.id);
    if (!removed) {
      throw new ConflictException(
        'Este usuario no tiene activada la verificación en dos pasos',
      );
    }
    await manager.increment(User, { id: user.id }, 'tokenVersion', 1);
    await this.record(manager, 'reset', user, {
      id: actor.userId,
      firstName: actor.firstName,
      lastName: actor.lastName,
    });
  }

  async listEvents(tenantId: string): Promise<TwoFactorEvent[]> {
    return this.manager.find(TwoFactorEvent, {
      where: { tenantId },
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  // --- Interno -------------------------------------------------------------

  private purpose(userId: string): string {
    return `${SECRET_PURPOSE}:${userId}`;
  }

  private decrypt(row: UserTwoFactor): Buffer {
    try {
      return decryptSecret(row.secret, this.key, this.purpose(row.userId));
    } catch (err) {
      // JWT_SECRET ha cambiado: solo sirven los códigos de recuperación o que
      // un administrador lo restablezca.
      this.logger.error('No se puede descifrar un secreto de doble factor');
      throw err;
    }
  }

  private hashes(userId: string, codes: string[]): string[] {
    return codes.map((code) => recoveryCodeHash(userId, code));
  }

  private async findUser(userId: string): Promise<User> {
    const user = await this.manager.findOneBy(User, { id: userId });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user;
  }

  private async enabledRow(userId: string): Promise<UserTwoFactor> {
    const row = await this.manager.findOneBy(UserTwoFactor, {
      userId,
      enabledAt: Not(IsNull()),
    });
    if (!row) {
      throw new ConflictException(
        'La verificación en dos pasos no está activada',
      );
    }
    return row;
  }

  // Cada código vale una sola vez, aunque lleguen dos peticiones a la vez.
  private async consumeTotp(
    row: UserTwoFactor,
    code: string,
  ): Promise<boolean> {
    const step = matchTotp(this.decrypt(row), code);
    if (step === null) return false;
    const used = await this.manager.query<[unknown[], number]>(
      `UPDATE iam.user_two_factor SET last_used_step = $2
        WHERE user_id = $1 AND last_used_step < $2`,
      [row.userId, step],
    );
    return used[1] === 1;
  }

  // El fallo se apunta antes de comprobar y se borra si acierta: así, muchas
  // peticiones a la vez no se cuelan antes de que cuente la primera. La clave
  // lleva token_version: al cambiar la contraseña se empieza de cero.
  private async limited(
    user: TwoFactorUser,
    check: () => Promise<boolean>,
  ): Promise<void> {
    const key = `${user.id}:${user.tokenVersion ?? 0}`;
    if (shortTerm.isBlocked(key) || daily.isBlocked(key)) {
      throw new HttpException(
        'Demasiados códigos incorrectos. Espera unos minutos e inténtalo de nuevo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    shortTerm.recordFailure(key);
    daily.recordFailure(key);
    if (!(await check())) throw new BadRequestException(WRONG_CODE);
    shortTerm.reset(key);
    daily.reset(key);
  }

  private async checkPassword(user: User, password: string): Promise<void> {
    const ok = await loginThrottle.attempt(`account:${user.id}`, null, () =>
      argon2.verify(user.passwordHash, password),
    );
    if (!ok) throw new BadRequestException('La contraseña no es correcta');
  }

  private async remove(
    manager: EntityManager,
    userId: string,
  ): Promise<boolean> {
    await manager.delete(TrustedDevice, { userId });
    const result = await manager.delete(UserTwoFactor, {
      userId,
      enabledAt: Not(IsNull()),
    });
    return Boolean(result.affected);
  }

  private async record(
    manager: EntityManager,
    event: TwoFactorEventType,
    user: Pick<User, 'id' | 'tenantId' | 'firstName' | 'lastName'>,
    actor: Pick<User, 'id' | 'firstName' | 'lastName'>,
  ): Promise<void> {
    await manager.insert(TwoFactorEvent, {
      tenantId: user.tenantId,
      userId: user.id,
      userName: fullName(user),
      actorId: actor.id,
      actorName: fullName(actor),
      event,
    });
  }
}
