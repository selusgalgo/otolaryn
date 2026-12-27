import { IsDateString, IsOptional, Matches } from 'class-validator';
import { spanishMessage } from '../../shared/validation-messages.util';
import { UpdateScheduleDto } from './update-schedule.dto';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = spanishMessage('Indica las fechas del turno');
const FROM_MESSAGE = spanishMessage('Indica el día como AAAA-MM-DD');

// Un turno por fechas: del primer al último día, ambos incluidos, la semana de
// `days` sustituye a su horario de siempre.
export class SchedulePeriodDto extends UpdateScheduleDto {
  // IsDateString descarta días que no existen (el 31 de febrero).
  @IsDateString({ strict: true }, { message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  startsOn: string;

  @IsDateString({ strict: true }, { message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  endsOn: string;
}

export class AgendaScheduleQueryDto {
  // El primer día que se ve en la Agenda, si ya ha pasado: así también llegan
  // las ausencias, los festivos y los turnos terminados desde entonces.
  @IsOptional()
  @IsDateString({ strict: true }, { message: FROM_MESSAGE })
  @Matches(DATE_PATTERN, { message: FROM_MESSAGE })
  from?: string;
}

export class RosterQueryDto {
  // "YYYY-MM". Sin él, el mes en curso.
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: spanishMessage('Indica el mes como AAAA-MM'),
  })
  month?: string;
}
