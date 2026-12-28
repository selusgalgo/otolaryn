import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class VerifyTwoFactorDto {
  // Lo que devolvió POST /auth/login al pedir el código.
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  challenge: string;

  // De la app (6 cifras) o de recuperación.
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  code: string;

  @IsOptional()
  @IsBoolean()
  rememberDevice?: boolean;
}
