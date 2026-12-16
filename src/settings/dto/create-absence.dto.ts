import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { spanishMessage } from '../../shared/validation-messages.util';
import { TIME_PATTERN } from './update-schedule.dto';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = spanishMessage('Indica las fechas de la ausencia');
const TIME_MESSAGE = spanishMessage('Indica las horas de la ausencia');

export class CreateAbsenceDto {
  // Sin él, la ausencia es de toda la clínica (un festivo).
  @IsOptional()
  @IsUUID()
  practitionerId?: string;

  // IsDateString descarta días que no existen (el 31 de febrero).
  @IsDateString({ strict: true }, { message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  startsOn: string;

  @IsDateString({ strict: true }, { message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  endsOn: string;

  // Las dos o ninguna (días enteros).
  @IsOptional()
  @Matches(TIME_PATTERN, { message: TIME_MESSAGE })
  startTime?: string;

  @IsOptional()
  @Matches(TIME_PATTERN, { message: TIME_MESSAGE })
  endTime?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reason?: string;
}
