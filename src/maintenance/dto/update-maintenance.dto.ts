import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { MAINTENANCE_MODES } from '../maintenance-state';
import type { MaintenanceMode } from '../maintenance-state';

export class UpdateMaintenanceDto {
  // Revisión que la persona tenía en pantalla: evita pisar un cambio hecho
  // entretanto por otra persona o desde la consola del servidor.
  @IsInt()
  @Min(-1)
  revision: number;

  @IsIn(MAINTENANCE_MODES, { message: 'El modo de servicio no es válido.' })
  mode: MaintenanceMode;

  @ValidateIf((dto: UpdateMaintenanceDto) => dto.mode !== 'normal')
  @IsString()
  @Length(1, 160, {
    message:
      'Escribe el título que verán las clínicas (máximo 160 caracteres).',
  })
  title?: string;

  @ValidateIf((dto: UpdateMaintenanceDto) => dto.mode !== 'normal')
  @IsString()
  @Length(1, 4000, {
    message:
      'Escribe el aviso que verán las clínicas (máximo 4000 caracteres).',
  })
  message?: string;

  @IsString()
  @Length(8, 2000, {
    message: 'Describe el motivo interno con al menos 8 caracteres.',
  })
  reason: string;

  // Vacío u omitido = todas las clínicas.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  tenantIds?: string[];

  @IsOptional()
  @IsISO8601({ strict: true })
  @MaxLength(40)
  nextUpdateAt?: string | null;
}
