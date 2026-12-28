import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class StartTwoFactorDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  password: string;
}

export class TwoFactorCodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  code: string;
}

export class DisableTwoFactorDto extends TwoFactorCodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  password: string;
}
