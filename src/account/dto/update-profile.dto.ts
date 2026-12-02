import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName: string;

  // Optional and nullable-by-emptiness: an empty string means "clear my
  // username", not "leave it unset" — see AccountService.updateProfile.
  @IsOptional()
  @IsString()
  @MaxLength(50)
  // Login looks up the email column first, so an email-shaped username
  // could be shadowed by another clinic's user created with that email.
  @Matches(/^[^@]*$/, { message: 'El nombre de usuario no puede contener @' })
  username?: string;
}
