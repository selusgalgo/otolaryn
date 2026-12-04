import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

// Same 5-480 bounds as CreateAppointmentDto.durationMinutes — a clinic
// can't configure a default outside what an actual appointment could ever
// have anyway.
export class UpdateAppointmentDefaultsDto {
  @IsInt()
  @Min(5)
  @Max(480)
  defaultDurationMinutes: number;

  // Las que se ofrecen al dar una cita; la de por defecto tiene que ser una
  // de ellas. Sin enviarlas se conservan las que hubiera.
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(5, { each: true })
  @Max(480, { each: true })
  durationOptions?: number[];
}
