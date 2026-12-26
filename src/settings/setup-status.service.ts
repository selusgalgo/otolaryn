import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { passesConsultationSql } from '../iam/practitioner.util';
import { TenancyContext } from '../tenancy/tenancy-context';
import type { SetupAssistantDto } from './dto/setup-assistant.dto';
import type { SetupReviewsDto } from './dto/setup-reviews.dto';
import {
  confirmSetupStep,
  setSetupAssistantStatus,
  type SetupAssistantState,
  type SetupAssistantStatus,
  type SetupStep,
} from './setup-assistant.util';
import {
  buildSetupMilestones,
  type SetupMilestone,
  showSetupOnDashboard,
} from './setup-status.util';

interface TenantRow {
  name: string | null;
  address: string | null;
  phone: string | null;
  tax_id: string | null;
  email: string | null;
  website: string | null;
  health_registry_number: string | null;
  holiday_region: string | null;
  antecedents_reviewed_at: Date | null;
  antecedents_reviewer: string | null;
  insurers_reviewed_at: Date | null;
  insurers_reviewer: string | null;
  agenda_ready_at: Date | null;
  consultation_ready_at: Date | null;
  clinic_hours: number;
  practitioners: number;
  appointment_types: number;
  whatsapp_types: number;
  privacy_notices: number;
  setup_assistant_status: SetupAssistantStatus;
  setup_steps_confirmed: SetupStep[];
}

export interface SetupState {
  milestones: SetupMilestone[];
  // Si se enseña en Inicio al administrador.
  showOnDashboard: boolean;
  // El asistente de configuración: cómo se dejó y qué pasos se han revisado.
  assistant: SetupAssistantState;
}

// Siempre dentro de la petición de la clínica (TenantContextInterceptor): la
// conexión de WhatsApp está en una tabla con RLS.
@Injectable()
export class SetupStatusService {
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly config: ConfigService,
  ) {}

  async status(): Promise<SetupState> {
    const manager = this.tenancy.manager;
    const tenantId = this.tenancy.tenantId;
    const [row] = await manager.query<TenantRow[]>(
      `SELECT t.name, t.address, t.phone, t.tax_id, t.email, t.website,
              t.health_registry_number, t.holiday_region,
              t.antecedents_reviewed_at, t.insurers_reviewed_at,
              t.agenda_ready_at, t.consultation_ready_at,
              t.setup_assistant_status, t.setup_steps_confirmed,
              NULLIF(concat_ws(' ', ua.first_name, ua.last_name), '') AS antecedents_reviewer,
              NULLIF(concat_ws(' ', ui.first_name, ui.last_name), '') AS insurers_reviewer,
              (SELECT count(*)::int FROM iam.clinic_hours h WHERE h.tenant_id = t.id) AS clinic_hours,
              (SELECT count(*)::int FROM iam.users u
                 WHERE u.tenant_id = t.id AND u.active = true AND ${passesConsultationSql('u')}) AS practitioners,
              (SELECT count(*)::int FROM iam.appointment_types a
                 WHERE a.tenant_id = t.id AND a.archived_at IS NULL) AS appointment_types,
              (SELECT count(*)::int FROM iam.appointment_types a
                 WHERE a.tenant_id = t.id AND a.archived_at IS NULL AND a.whatsapp) AS whatsapp_types,
              (SELECT count(*)::int FROM public.consent_templates c
                 WHERE c.tenant_id = t.id AND c.kind = 'informativa'
                   AND c.archived_at IS NULL) AS privacy_notices
       FROM iam.tenants t
       LEFT JOIN iam.users ua ON ua.id = t.antecedents_reviewed_by
       LEFT JOIN iam.users ui ON ui.id = t.insurers_reviewed_by
       WHERE t.id = $1`,
      [tenantId],
    );
    if (!row) throw new NotFoundException();

    const milestones = buildSetupMilestones({
      clinicHours: row.clinic_hours,
      // Una clínica anterior al asistente ya usa su horario.
      hoursReviewed:
        row.setup_assistant_status === null ||
        row.setup_steps_confirmed.includes('hours'),
      practitioners: row.practitioners,
      appointmentTypes: row.appointment_types,
      holidayRegion: row.holiday_region,
      clinic: {
        name: row.name,
        address: row.address,
        phone: row.phone,
        taxId: row.tax_id,
        email: row.email,
        website: row.website,
        healthRegistryNumber: row.health_registry_number,
      },
      antecedentsReview: row.antecedents_reviewed_at && {
        at: row.antecedents_reviewed_at,
        by: row.antecedents_reviewer,
      },
      insurersReview: row.insurers_reviewed_at && {
        at: row.insurers_reviewed_at,
        by: row.insurers_reviewer,
      },
      privacyNotices: row.privacy_notices,
      agendaReadyAt: row.agenda_ready_at,
      consultationReadyAt: row.consultation_ready_at,
      whatsapp: await this.whatsapp(row.whatsapp_types),
    });

    // La primera vez que cada hito queda completo se apunta, para saber
    // después si deja de estarlo.
    const done = (key: string) =>
      milestones.find((m) => m.key === key)?.status === 'done';
    const agendaReady = !!row.agenda_ready_at || done('agenda');
    const consultationReady =
      !!row.consultation_ready_at || done('consultation');
    if (
      (done('agenda') && !row.agenda_ready_at) ||
      (done('consultation') && !row.consultation_ready_at)
    )
      await manager.query(
        `UPDATE iam.tenants SET
           agenda_ready_at = CASE WHEN $2 THEN COALESCE(agenda_ready_at, now()) ELSE agenda_ready_at END,
           consultation_ready_at = CASE WHEN $3 THEN COALESCE(consultation_ready_at, now()) ELSE consultation_ready_at END
         WHERE id = $1`,
        [tenantId, done('agenda'), done('consultation')],
      );

    return {
      milestones,
      showOnDashboard: showSetupOnDashboard(
        milestones,
        agendaReady && consultationReady,
      ),
      assistant: {
        status: row.setup_assistant_status,
        confirmedSteps: row.setup_steps_confirmed,
      },
    };
  }

  async updateAssistant(dto: SetupAssistantDto): Promise<SetupState> {
    const { manager, tenantId } = this.tenancy;
    if (dto.confirmedStep)
      await confirmSetupStep(manager, tenantId, dto.confirmedStep);
    if (dto.status)
      await setSetupAssistantStatus(manager, tenantId, dto.status);
    return this.status();
  }

  async setReviews(userId: string, dto: SetupReviewsDto): Promise<SetupState> {
    const columns = {
      antecedentes: ['antecedents_reviewed_at', 'antecedents_reviewed_by'],
      insurers: ['insurers_reviewed_at', 'insurers_reviewed_by'],
    } as const;
    for (const key of ['antecedentes', 'insurers'] as const) {
      const value = dto[key];
      if (value === undefined) continue;
      const [at, by] = columns[key];
      await this.tenancy.manager.query(
        value
          ? `UPDATE iam.tenants SET ${at} = now(), ${by} = $2 WHERE id = $1`
          : `UPDATE iam.tenants SET ${at} = NULL, ${by} = NULL WHERE id = $1`,
        value ? [this.tenancy.tenantId, userId] : [this.tenancy.tenantId],
      );
    }
    return this.status();
  }

  private async whatsapp(whatsappTypes: number) {
    const manager = this.tenancy.manager;
    const tenantId = this.tenancy.tenantId;
    const [settings] = await manager.query<
      {
        platform_enabled: boolean;
        clinic_enabled: boolean;
        practitioners: number;
      }[]
    >(
      `SELECT platform_enabled, clinic_enabled,
              cardinality(practitioner_ids)::int AS practitioners
       FROM iam.whatsapp_booking_settings WHERE tenant_id = $1`,
      [tenantId],
    );
    if (!settings?.platform_enabled) return null;
    const [connection] = await manager.query<
      { status: string; last_check_error: string | null }[]
    >(
      'SELECT status, last_check_error FROM public.whatsapp_tenant_connections WHERE tenant_id = $1',
      [tenantId],
    );
    // La integración que la plataforma configura en el servidor para esta
    // clínica también recibe los mensajes.
    const integration =
      this.config.get<string>('WHATSAPP_BOOKING_TENANT_ID')?.trim() ?? '';
    const viaIntegration =
      !!integration && integration.toLowerCase() === tenantId.toLowerCase();
    return {
      connected: connection?.status === 'ready' || viaIntegration,
      problem:
        !!connection?.last_check_error ||
        connection?.status === 'error' ||
        connection?.status === 'disconnected',
      clinicEnabled: settings.clinic_enabled,
      practitioners: settings.practitioners,
      whatsappTypes,
    };
  }
}
