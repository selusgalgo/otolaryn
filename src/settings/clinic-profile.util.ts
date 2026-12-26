import { BadRequestException } from '@nestjs/common';
import type { Tenant } from '../iam/entities/tenant.entity';
import { assertCompletePhone } from '../shared/phone.util';
import {
  isValidSpanishTaxId,
  normalizeCompact,
} from '../sepa/sepa-validation.util';

// Lo que sale en la cabecera de los PDF y en Configuración → Perfil de la
// clínica. Todo menos el nombre es opcional: los PDF solo muestran lo que
// esté relleno.
export interface ClinicProfile {
  name: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  taxId: string | null;
  email: string | null;
  website: string | null;
  healthRegistryNumber: string | null;
  logo: string | null;
}

export type ClinicProfileFields = Omit<ClinicProfile, 'logo'>;

// logo: undefined deja el guardado (no se subió archivo), null lo quita
// («Quitar logo»), un texto lo sustituye por ese data: URI.
export interface UpdateClinicProfileInput extends ClinicProfileFields {
  logo?: string | null;
}

export function toClinicProfile(tenant: Tenant): ClinicProfile {
  return {
    name: tenant.name,
    tagline: tenant.tagline,
    address: tenant.address,
    phone: tenant.phone,
    taxId: tenant.taxId,
    email: tenant.email,
    website: tenant.website,
    healthRegistryNumber: tenant.healthRegistryNumber,
    logo: tenant.logo,
  };
}

export function applyClinicProfile(
  tenant: Tenant,
  input: UpdateClinicProfileInput,
): void {
  assertCompletePhone(input.phone, tenant.phone);
  tenant.name = input.name;
  tenant.tagline = input.tagline;
  tenant.address = input.address;
  tenant.phone = input.phone;
  tenant.taxId = input.taxId;
  tenant.email = input.email;
  tenant.website = input.website;
  tenant.healthRegistryNumber = input.healthRegistryNumber;
  if (input.logo !== undefined) {
    tenant.logo = input.logo;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

// Sin `max`, sin límite: el subtítulo, la dirección y el teléfono nunca lo
// tuvieron y lo ya guardado se tiene que poder volver a guardar.
function optional(value: unknown, max?: number, label?: string): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (max !== undefined && trimmed.length > max) {
    throw new BadRequestException(`${label}: como máximo ${max} caracteres`);
  }
  return trimmed;
}

// La web se acepta con o sin «https://» («www.clinica.es»), pero tiene que
// ser una dirección de verdad: http o https y con un dominio con punto.
function website(value: unknown): string | null {
  const text = optional(value, 200, 'La web');
  if (!text) return null;
  let url: URL | null = null;
  try {
    url = new URL(HAS_SCHEME.test(text) ? text : `https://${text}`);
  } catch {
    url = null;
  }
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    !url.hostname.includes('.')
  ) {
    throw new BadRequestException(
      'La web no es una dirección válida (p. ej. www.clinica.es)',
    );
  }
  return text;
}

// Campos de texto del PATCH multipart de Configuración y de Plataforma
// (el logo va aparte, como archivo). El CIF se guarda compacto y en
// mayúsculas, y vale tanto el de una sociedad como el NIF de un autónomo.
export function parseClinicProfileFields(
  body: Record<string, unknown>,
): ClinicProfileFields {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    throw new BadRequestException('El nombre de la clínica es obligatorio');
  }

  const rawTaxId = optional(body.taxId, 20, 'El CIF');
  const taxId = rawTaxId ? normalizeCompact(rawTaxId) : null;
  if (taxId && !isValidSpanishTaxId(taxId)) {
    throw new BadRequestException(
      'El CIF no es válido: revisa las letras y los números',
    );
  }

  const email = optional(body.email, 254, 'El email');
  if (email && !EMAIL.test(email)) {
    throw new BadRequestException(
      'El email no es válido (p. ej. recepcion@clinica.es)',
    );
  }

  return {
    name,
    tagline: optional(body.tagline),
    address: optional(body.address),
    phone: optional(body.phone),
    taxId,
    email: email ? email.toLowerCase() : null,
    website: website(body.website),
    healthRegistryNumber: optional(
      body.healthRegistryNumber,
      60,
      'El número de registro sanitario',
    ),
  };
}
