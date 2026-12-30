import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type UserRole = 'superadmin' | 'admin' | 'profesional' | 'recepcion';

// Only meaningful when role = 'admin' (see AdminStaffFunction migration's
// DB-level CHECK) — an owner/manager who also practices or also staffs the
// front desk, without giving up admin access. Never set for the other
// roles: they already say which one they are via role itself.
export type StaffFunction = 'profesional' | 'recepcion';

// Cómo se antepone el nombre de un médico en pantalla. Solo se usa para
// quien ejerce como médico; 'Dr.' por defecto (ver UserHonorific migration).
// '' es «sin tratamiento».
export type Honorific = 'Dr.' | 'Dra.' | '';
export type AgendaView = 'day' | 'week' | 'month';

// Deliberately NOT row-level-secured: login must look up a user by email
// before any tenant context exists, so this table can't depend on
// app.tenant_id being set. Isolation for this table is enforced the
// ordinary way (tenant_id is only ever read off the row found by email,
// never trusted from client input).
@Entity({ schema: 'iam', name: 'users' })
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Null only for 'superadmin' — every other role belongs to exactly one
  // tenant. Enforced at the DB level by users_tenant_superadmin_check, not
  // just here.
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId: string | null;

  @Column()
  email: string;

  // Alternative login identifier, optional — see users_username_lower_idx
  // (partial unique index, only enforced among rows that set one).
  @Column({ type: 'text', nullable: true })
  username: string | null;

  @Column({ name: 'first_name' })
  firstName: string;

  @Column({ name: 'last_name' })
  lastName: string;

  @Column({ name: 'password_hash' })
  passwordHash: string;

  @Column({ default: 'profesional' })
  role: UserRole;

  @Column({ name: 'staff_function', type: 'text', nullable: true })
  staffFunction: StaffFunction | null;

  @Column({ type: 'text', default: 'Dr.' })
  honorific: Honorific;

  // Blocks login (AuthService.login, JwtStrategy.validate) and drops the
  // user out of the "Profesional" bookable picker (UsersService.findAll)
  // without deleting the row — appointments/clinical_entries referencing
  // them keep resolving their name normally. True for every existing user
  // by default; only an admin flipping this to false is new.
  @Column({ default: true })
  active: boolean;

  // Goes into every JWT as `tv`; JwtStrategy rejects a token whose value no
  // longer matches. Bumped on password change/reset and on logout so those
  // actually end existing sessions (migration UserTokenVersion1738800000000).
  @Column({ name: 'token_version', type: 'integer', default: 0 })
  tokenVersion: number;

  // Only meaningful for role = 'profesional' — admin/recepcion are never
  // checked against this (see AgendaAccessGuard) and UsersService.update()
  // forces it back to true the moment a user stops being 'profesional',
  // so it never lingers stale. Lets an admin take the Agenda module away
  // from a specific doctor (can't see it, can't book/edit a cita) without
  // touching their role. True by default — nobody loses access until an
  // admin deliberately flips this.
  @Column({ name: 'agenda_access', default: true })
  agendaAccess: boolean;

  @Column({ name: 'agenda_view', type: 'text', default: 'month' })
  agendaView: AgendaView;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
