import { BadRequestException } from '@nestjs/common';
import type { Tenant } from '../iam/entities/tenant.entity';
import type { UpdateAppointmentDefaultsDto } from './dto/update-appointment-defaults.dto';

export interface AppointmentDefaults {
  defaultDurationMinutes: number;
  durationOptions: number[];
}

// Compartido por Configuración (admin, su clínica) y Plataforma (superadmin,
// cualquiera).
export function appointmentDefaultsOf(tenant: Tenant): AppointmentDefaults {
  return {
    defaultDurationMinutes: tenant.defaultAppointmentDurationMinutes,
    durationOptions: tenant.appointmentDurationOptions,
  };
}

export function applyAppointmentDefaults(
  tenant: Tenant,
  dto: UpdateAppointmentDefaultsDto,
): void {
  const { defaultDurationMinutes, durationOptions } = dto;
  if (durationOptions && !durationOptions.includes(defaultDurationMinutes)) {
    throw new BadRequestException(
      'La duración por defecto tiene que ser una de las duraciones de la lista',
    );
  }
  tenant.defaultAppointmentDurationMinutes = defaultDurationMinutes;
  tenant.appointmentDurationOptions = [
    ...new Set([
      ...(durationOptions ?? tenant.appointmentDurationOptions),
      defaultDurationMinutes,
    ]),
  ].sort((a, b) => a - b);
}
