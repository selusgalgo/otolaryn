import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import type {
  Honorific,
  StaffFunction,
  UserRole,
} from '../../iam/entities/user.entity';
import {
  ASSIGNABLE_ROLES,
  HONORIFICS,
  STAFF_FUNCTIONS,
} from './create-user.dto';

// All fields optional — a caller sends only what it's changing.
export class UpdateUserDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  // Empty string clears it (same convention as AccountService.updateProfile)
  // — a bare @IsOptional() lets "" through since undefined is what's
  // actually optional, not falsy values.
  @IsOptional()
  @IsString()
  @MaxLength(50)
  // Login looks up the email column first, so an email-shaped username
  // could be shadowed by another clinic's user created with that email.
  @Matches(/^[^@]*$/, { message: 'El nombre de usuario no puede contener @' })
  username?: string;

  @IsOptional()
  @IsIn(ASSIGNABLE_ROLES)
  role?: UserRole;

  // Same '' = "solo administrador" convention as CreateUserDto.
  @IsOptional()
  @IsIn([...STAFF_FUNCTIONS, ''])
  staffFunction?: StaffFunction | '';

  // Only meaningful when role is (already, or about to become) profesional
  // — UsersService.update() forces it back to true otherwise, same
  // "doesn't apply, don't let it linger stale" spirit as staffFunction
  // above.
  @IsOptional()
  @IsBoolean()
  agendaAccess?: boolean;

  // Ver CreateUserDto.honorific.
  @IsOptional()
  @IsIn(HONORIFICS)
  honorific?: Honorific;
}
