import { Injectable } from '@nestjs/common';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { TenancyContext } from '../tenancy/tenancy-context';

export type AccessAction = 'ficha' | 'consulta' | 'pdf';
export type AccessPdf = 'ficha' | 'tratamiento' | 'informe' | 'consentimiento';

export type AccessRecord =
  | { action: 'ficha'; patientId: string }
  | { action: 'consulta'; patientId: string; clinicalEntryId: string }
  | {
      action: 'pdf';
      patientId: string;
      detail: AccessPdf;
      clinicalEntryId?: string;
    };

// Abrir la misma ficha o la misma consulta varias veces seguidas (volver a
// ella, refrescar tras guardar) cuenta como un solo acceso si no han pasado
// estos minutos. Cada PDF se apunta siempre: es una acción deliberada.
export const ACCESS_LOG_REPEAT_MINUTES = 10;

export interface AccessLogRow {
  id: string;
  occurredAt: Date;
  userId: string;
  userName: string;
  userRole: string;
  patientId: string;
  patientName: string | null;
  clinicalEntryId: string | null;
  visitDate: Date | null;
  action: AccessAction;
  detail: AccessPdf | null;
}

export function accessUserName(user: CurrentUserPayload): string {
  return (
    `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() ||
    'Usuario sin nombre'
  );
}

// Registro de accesos a datos de pacientes (ver AccessLog1740700000000). Se
// escribe en la misma transacción que la lectura (la de
// TenantContextInterceptor): si no se puede apuntar, la lectura tampoco se
// sirve.
@Injectable()
export class AccessLogService {
  constructor(private readonly tenancy: TenancyContext) {}

  async record(user: CurrentUserPayload, access: AccessRecord): Promise<void> {
    const clinicalEntryId =
      access.action === 'ficha' ? null : (access.clinicalEntryId ?? null);
    const detail = access.action === 'pdf' ? access.detail : null;
    await this.tenancy.manager.query(
      `INSERT INTO public.access_log
         (tenant_id, user_id, user_name, user_role, patient_id,
          clinical_entry_id, action, detail)
       SELECT $1::uuid, $2::uuid, $3::text, $4::text, $5::uuid,
              $6::uuid, $7::text, $8::text
       WHERE $7::text = 'pdf' OR NOT EXISTS (
         SELECT 1 FROM public.access_log l
         WHERE l.tenant_id = $1::uuid AND l.user_id = $2::uuid
           AND l.patient_id = $5::uuid AND l.action = $7::text
           AND l.clinical_entry_id IS NOT DISTINCT FROM $6::uuid
           AND l.occurred_at > now() - make_interval(mins => $9::int)
       )`,
      [
        this.tenancy.tenantId,
        user.userId,
        accessUserName(user),
        user.role,
        access.patientId,
        clinicalEntryId,
        access.action,
        detail,
        ACCESS_LOG_REPEAT_MINUTES,
      ],
    );
  }

  // Lo más reciente primero, de un paciente, de un usuario o de los dos. El
  // nombre del paciente sale de su ficha (también si está dado de baja).
  async list(filter: {
    patientId?: string;
    userId?: string;
    page: number;
    pageSize: number;
  }): Promise<{
    data: AccessLogRow[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const { page, pageSize } = filter;
    const where = `l.tenant_id = $1::uuid
      AND ($2::uuid IS NULL OR l.patient_id = $2::uuid)
      AND ($3::uuid IS NULL OR l.user_id = $3::uuid)`;
    const params = [
      this.tenancy.tenantId,
      filter.patientId ?? null,
      filter.userId ?? null,
    ];
    // Misma transacción, misma conexión: las consultas van una detrás de otra.
    const manager = this.tenancy.manager;
    const data = await manager.query<AccessLogRow[]>(
      `SELECT l.id, l.occurred_at AS "occurredAt", l.user_id AS "userId",
                l.user_name AS "userName", l.user_role AS "userRole",
                l.patient_id AS "patientId",
                NULLIF(concat_ws(' ', p.first_name, p.last_name), '') AS "patientName",
                l.clinical_entry_id AS "clinicalEntryId",
                ce.visit_date AS "visitDate", l.action, l.detail
         FROM public.access_log l
         LEFT JOIN public.patients p ON p.id = l.patient_id
         LEFT JOIN public.clinical_entries ce ON ce.id = l.clinical_entry_id
         WHERE ${where}
         ORDER BY l.occurred_at DESC, l.id DESC
         LIMIT $4 OFFSET $5`,
      [...params, pageSize, (page - 1) * pageSize],
    );
    const [{ total }] = await manager.query<{ total: number }[]>(
      `SELECT count(*)::int AS total FROM public.access_log l WHERE ${where}`,
      params,
    );
    return { data, total, page, pageSize };
  }
}
