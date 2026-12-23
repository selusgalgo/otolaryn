import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { spanishMessage } from '../../shared/validation-messages.util';
import { HOLIDAY_REGION_CODES } from '../holidays/spain-holidays';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = spanishMessage('Indica el día del festivo');
const NAME_MESSAGE = spanishMessage('Indica el nombre del festivo');

export class SetHolidayRegionDto {
  // null: sin comunidad autónoma, solo los festivos nacionales.
  @ValidateIf((dto: SetHolidayRegionDto) => dto.region !== null)
  @IsIn(HOLIDAY_REGION_CODES, {
    message: spanishMessage('Elige una comunidad autónoma de la lista'),
  })
  region: string | null;
}

export class CreateHolidayDto {
  // IsDateString descarta días que no existen (el 31 de febrero).
  @IsDateString({ strict: true }, { message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  date: string;

  @IsString({ message: NAME_MESSAGE })
  @MinLength(1, { message: NAME_MESSAGE })
  @MaxLength(120)
  name: string;
}

export class UpdateHolidayDto {
  @IsOptional()
  @IsDateString({ strict: true }, { message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  date?: string;

  @IsOptional()
  @IsString({ message: NAME_MESSAGE })
  @MinLength(1, { message: NAME_MESSAGE })
  @MaxLength(120)
  name?: string;
}
