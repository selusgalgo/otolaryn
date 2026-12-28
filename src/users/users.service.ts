import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { Not, QueryFailedError } from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { ClinicalEntryAttachment } from '../clinical-entries/entities/clinical-entry-attachment.entity';
import { ClinicalEntry } from '../clinical-entries/entities/clinical-entry.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { User, UserRole } from '../iam/entities/user.entity';
import { passesConsultationQb } from '../iam/practitioner.util';
import { TwoFactorService } from '../iam/two-factor/two-factor.service';
import { AttachmentStorage } from '../attachments/attachment-storage.service';
import { TenancyContext } from '../tenancy/tenancy-context';
import { CreateUserDto } from './dto/create-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const UNIQUE_VIOLATION = '23505';

export type SafeUser = Omit<
  User,
  'passwordHash' | 'agendaView' | 'tokenVersion'
>;

// iam.users carries no RLS (see User entity comment) — every query here
// must filter by tenant_id explicitly, the same way login itself does.
// Using tenancyContext.manager (not a plain @InjectRepository) anyway,
// since this still needs to run inside the request's transaction alongside
// everything else the interceptor sets up.
@Injectable()
export class UsersService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly attachmentStorage: AttachmentStorage,
    private readonly twoFactor: TwoFactorService,
  ) {}

  private get repo() {
    return this.tenancyContext.manager.getRepository(User);
  }

  async findAll(role?: UserRole, bookableOnly?: boolean): Promise<SafeUser[]> {
    const qb = this.repo
      .createQueryBuilder('u')
      .where('u.tenantId = :tenantId', {
        tenantId: this.tenancyContext.tenantId,
      })
      .orderBy('u.createdAt', 'DESC');

    if (bookableOnly) {
      qb.andWhere(passesConsultationQb('u'));
      // A deactivated profesional keeps every appointment/clinical entry
      // already tied to them (see UserActive1735500000000) but has no
      // business being offered for a *new* one — this is the only listing
      // that feeds the "Profesional" picker when booking.
      qb.andWhere('u.active = true');
    } else if (role) {
      qb.andWhere('u.role = :role', { role });
    }

    const users = await qb.getMany();
    return users.map(stripPasswordHash);
  }

  async create(dto: CreateUserDto): Promise<SafeUser> {
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const user = this.repo.create({
      tenantId: this.tenancyContext.tenantId,
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      role: dto.role,
      staffFunction: dto.role === 'admin' ? dto.staffFunction || null : null,
      honorific: dto.honorific ?? 'Dr.',
      passwordHash,
    });

    try {
      const saved = await this.repo.save(user);
      return stripPasswordHash(saved);
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException('Ya existe un usuario con este email');
      }
      throw err;
    }
  }

  // tenantId filter here is load-bearing, same reason as findAll()'s: iam.
  // users has no RLS, so without it an admin could edit/reset any user in
  // the whole database by guessing a UUID, not just their own clinic's.
  private async findInOwnTenant(userId: string): Promise<User> {
    const user = await this.repo.findOne({
      where: { id: userId, tenantId: this.tenancyContext.tenantId },
    });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    return user;
  }

  async update(
    userId: string,
    dto: UpdateUserDto,
    currentUser: CurrentUserPayload,
  ): Promise<SafeUser> {
    const user = await this.findInOwnTenant(userId);

    // Mismas reglas que desactivar o eliminar (ver setActive/remove): antes
    // un cambio de rol se las saltaba, y un administrador podía quitarse a sí
    // mismo el rol (perdiendo al instante el acceso a Usuarios y
    // Configuración) o dejar la clínica sin ningún administrador activo.
    if (
      user.role === 'admin' &&
      dto.role !== undefined &&
      dto.role !== 'admin'
    ) {
      if (userId === currentUser.userId) {
        throw new BadRequestException(
          'No puedes quitarte a ti mismo el rol de administrador',
        );
      }
      if (user.active) {
        const activeAdmins = await this.repo.count({
          where: {
            tenantId: this.tenancyContext.tenantId,
            role: 'admin',
            active: true,
          },
        });
        if (activeAdmins <= 1) {
          throw new ConflictException(
            'No puedes quitar el rol al único administrador activo de la clínica',
          );
        }
      }
    }
    if (dto.email !== undefined) user.email = dto.email;
    if (dto.firstName !== undefined) user.firstName = dto.firstName;
    if (dto.lastName !== undefined) user.lastName = dto.lastName;
    if (dto.username !== undefined) user.username = dto.username || null;
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.staffFunction !== undefined)
      user.staffFunction = dto.staffFunction || null;
    if (dto.agendaAccess !== undefined) user.agendaAccess = dto.agendaAccess;
    // A diferencia de staffFunction y agendaAccess, no se reinicia al cambiar
    // de rol: es una preferencia de cómo se escribe el nombre, y si alguien
    // deja de ser médico sus consultas pasadas deben seguir mostrando el
    // tratamiento con el que se firmaron.
    if (dto.honorific !== undefined) user.honorific = dto.honorific;
    // Whatever staffFunction ends up as above, it only survives if the
    // user is (still, or now) an admin — same invariant as create(), and
    // what stops a role change away from admin leaving a stale value.
    if (user.role !== 'admin') user.staffFunction = null;
    // Same spirit for agendaAccess: meaningless outside role 'profesional'
    // — forced back to true the moment a user stops being one, so the
    // flag never lingers stale/false on an admin or recepcion account.
    if (user.role !== 'profesional') user.agendaAccess = true;

    try {
      const saved = await this.repo.save(user);
      return stripPasswordHash(saved);
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException(
          'Ya existe un usuario con este email o nombre de usuario',
        );
      }
      throw err;
    }
  }

  async resetPassword(userId: string, dto: ResetPasswordDto): Promise<void> {
    const user = await this.findInOwnTenant(userId);
    user.passwordHash = await argon2.hash(dto.newPassword, {
      type: argon2.argon2id,
    });
    // Cierra las sesiones abiertas con la contraseña anterior.
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await this.repo.save(user);
  }

  async resetTwoFactor(
    userId: string,
    actor: CurrentUserPayload,
  ): Promise<void> {
    const user = await this.findInOwnTenant(userId);
    await this.twoFactor.reset(this.tenancyContext.manager, user, actor);
  }

  // A hard delete — iam.users has no soft-delete concept (unlike patients),
  // and an account someone no longer works with isn't clinical data worth
  // retaining. Three guards, in order: never your own account (would lock
  // you out mid-session), never the clinic's last admin (would leave it
  // unmanageable — currently only reachable if a future platform-level
  // delete route calls this without also being that admin, since today
  // only an admin can call this route at all, so a lone admin always hits
  // the self-check first), and never someone with real history behind
  // them — same "must never orphan real data" rule as
  // InsuranceService.remove/AntecedentesService.removeType, just against
  // appointments/clinical_entries instead of patients.
  async remove(userId: string, currentUser: CurrentUserPayload): Promise<void> {
    const user = await this.findInOwnTenant(userId);

    if (userId === currentUser.userId) {
      throw new BadRequestException('No puedes eliminar tu propia cuenta');
    }

    if (user.role === 'admin') {
      // active: true here (not just role) — a clinic with one active admin
      // and two already-deactivated ones only really has one, and deleting
      // that last one would leave it with nobody who can log in at all.
      const remainingActiveAdmins = await this.repo.count({
        where: {
          tenantId: this.tenancyContext.tenantId,
          role: 'admin',
          active: true,
        },
      });
      if (remainingActiveAdmins <= 1) {
        throw new ConflictException(
          'No puedes eliminar al único administrador de la clínica',
        );
      }
    }

    const manager = this.tenancyContext.manager;
    // También las eliminadas (deleted_at): la fila sigue ahí, a su nombre, y
    // la base de datos no deja borrar al usuario.
    const [hasAppointments, hasClinicalEntries, hasUploads] = await Promise.all(
      [
        manager.exists(Appointment, {
          where: { practitionerId: userId },
          withDeleted: true,
        }),
        // Solo las cerradas (firmadas o anteriores a la firma) cuentan como
        // historia clínica asociada (un borrador no lo es), tanto si las
        // escribió como si es su profesional responsable.
        manager.exists(ClinicalEntry, {
          where: [
            { authorUserId: userId, status: Not('borrador') },
            { practitionerUserId: userId, status: Not('borrador') },
          ],
          withDeleted: true,
        }),
        // Archivos que adjuntó a consultas de otras personas. Los de sus propios
        // borradores se van con ellos.
        manager
          .createQueryBuilder(ClinicalEntryAttachment, 'a')
          .innerJoin(ClinicalEntry, 'e', 'e.id = a.clinicalEntryId')
          .withDeleted()
          .where('a.uploadedByUserId = :userId', { userId })
          .andWhere("NOT (e.authorUserId = :userId AND e.status = 'borrador')")
          .getExists(),
      ],
    );
    if (hasAppointments || hasClinicalEntries || hasUploads) {
      throw new ConflictException(
        'Este usuario tiene citas, consultas o archivos a su nombre (cuentan también las citas eliminadas), así que no se puede eliminar. Desactiva su cuenta: perderá el acceso y todo se conserva.',
      );
    }
    // Sus borradores (author_user_id es NOT NULL) se van con él, y también los
    // archivos adjuntos de esos borradores (las filas, en cascada; los archivos
    // de disco hay que borrarlos aparte).
    const draftFiles = (await manager.query(
      `SELECT a.storage_key
         FROM public.clinical_entry_attachments a
         JOIN public.clinical_entries e ON e.id = a.clinical_entry_id
        WHERE e.author_user_id = $1 AND e.status = 'borrador'`,
      [userId],
    )) as { storage_key: string }[];
    await manager.delete(ClinicalEntry, {
      authorUserId: userId,
      status: 'borrador',
    });
    // Los borradores que escribió otra persona con él como responsable se
    // conservan, pero sin responsable: habrá que elegir otro al firmarlos.
    await manager.update(
      ClinicalEntry,
      { practitionerUserId: userId, status: 'borrador' },
      { practitionerUserId: null },
    );

    await this.repo.delete({ id: userId });
    // Lo último: si la base de datos rechaza el borrado, la transacción se
    // deshace, pero un archivo borrado del disco no vuelve.
    await this.attachmentStorage.deleteMany(
      draftFiles.map((f) => f.storage_key),
    );
  }

  // Lo que se perdería al eliminarlo, para avisar antes: los borradores que
  // escribió y sus archivos.
  async deletionImpact(
    userId: string,
  ): Promise<{ drafts: number; attachments: number }> {
    await this.findInOwnTenant(userId);
    const drafts = { authorUserId: userId, status: 'borrador' as const };
    const manager = this.tenancyContext.manager;
    return {
      drafts: await manager.count(ClinicalEntry, { where: drafts }),
      attachments: await manager
        .createQueryBuilder(ClinicalEntryAttachment, 'a')
        .innerJoin(ClinicalEntry, 'e', 'e.id = a.clinicalEntryId')
        .where('e.authorUserId = :authorUserId AND e.status = :status', drafts)
        .getCount(),
    };
  }

  // The non-destructive alternative to remove() — a profesional who left
  // the clinic keeps every appointment/clinical entry they ever touched,
  // just loses the ability to log in (AuthService.login/JwtStrategy both
  // check this) and drops out of the "Profesional" bookable picker
  // (findAll's bookableOnly branch above). Same two guards as remove()
  // when deactivating (never yourself, never the clinic's last active
  // admin) — reactivating needs neither, it only ever restores access.
  async setActive(
    userId: string,
    active: boolean,
    currentUser: CurrentUserPayload,
  ): Promise<SafeUser> {
    const user = await this.findInOwnTenant(userId);

    if (!active) {
      if (userId === currentUser.userId) {
        throw new BadRequestException('No puedes desactivar tu propia cuenta');
      }
      if (user.role === 'admin') {
        const remainingActiveAdmins = await this.repo.count({
          where: {
            tenantId: this.tenancyContext.tenantId,
            role: 'admin',
            active: true,
          },
        });
        if (remainingActiveAdmins <= 1) {
          throw new ConflictException(
            'No puedes desactivar al único administrador activo de la clínica',
          );
        }
      }
    }

    user.active = active;
    const saved = await this.repo.save(user);
    return stripPasswordHash(saved);
  }
}

function stripPasswordHash(user: User): SafeUser {
  return {
    id: user.id,
    tenantId: user.tenantId,
    email: user.email,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    staffFunction: user.staffFunction,
    honorific: user.honorific,
    active: user.active,
    agendaAccess: user.agendaAccess,
    createdAt: user.createdAt,
  };
}
