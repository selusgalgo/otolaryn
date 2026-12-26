import { PartialType } from '@nestjs/mapped-types';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { spanishMessage } from '../../shared/validation-messages.util';

export class CreateAppointmentTypeDto {
  @IsString({ message: spanishMessage('Indica el nombre del tipo de cita') })
  @Matches(/\S/, {
    message: spanishMessage('Indica el nombre del tipo de cita'),
  })
  @MaxLength(60, {
    message: spanishMessage('El nombre admite como mucho 60 caracteres'),
  })
  name: string;

  @IsInt({ message: spanishMessage('Indica la duración en minutos') })
  @Min(5, { message: spanishMessage('La duración mínima es de 5 minutos') })
  @Max(480, { message: spanishMessage('La duración máxima es de 480 minutos') })
  durationMinutes: number;

  // Vacío: cualquiera que pase consulta.
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  practitionerIds: string[];

  @IsBoolean()
  whatsapp: boolean;
}

export class UpdateAppointmentTypeDto extends PartialType(
  CreateAppointmentTypeDto,
) {}
