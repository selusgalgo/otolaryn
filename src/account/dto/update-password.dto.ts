import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdatePasswordDto {
  @IsString()
  @MaxLength(1024)
  currentPassword: string;

  @IsString()
  @MinLength(8)
  // Caps the input argon2 has to hash, like LoginDto.
  @MaxLength(1024)
  newPassword: string;
}
