import { BadRequestException, Injectable } from '@nestjs/common';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import type { Honorific } from '../iam/entities/user.entity';
import {
  isActivePractitioner,
  passesConsultation,
  passesConsultationSql,
} from '../iam/practitioner.util';
import { TenancyContext } from '../tenancy/tenancy-context';

export type PractitionerSource = 'cita' | 'usuario';

export interface PractitionerSuggestion {
  practitionerId: string | null;
  source: PractitionerSource | null;
}

export interface ResponsibleOption {
  id: string;
  firstName: string;
  lastName: string;
  honorific: Honorific;
}

// Lo que necesita el selector «Profesional responsable» del formulario: quién
// puede serlo y cuál dejar elegido.
export interface ResponsibleOptions extends PractitionerSuggestion {
  options: ResponsibleOption[];
}

type Viewer = Pick<CurrentUserPayload, 'userId' | 'role' | 'staffFunction'>;

// Profesional responsable de una consulta (clinical_entries.practitioner_user_id),
// que no tiene por qué ser quien la escribe (author_user_id). Regla:
//   1. el que se elija expresamente, si pasa consulta;
//   2. si no, el de la cita del paciente ese mismo día (hora de la clínica);
//   3. si no hay cita, el usuario actual si pasa consulta;
//   4. si no, hay que elegirlo: una consulta firmada no se guarda sin él.
// La web usa suggest() para dejar el selector ya elegido; la API vuelve a
// aplicar la regla al guardar, así que no depende de lo que mande la web.
@Injectable()
export class ClinicalEntryPractitionerService {
  constructor(private readonly tenancyContext: TenancyContext) {}

  async assertCanBeResponsible(userId: string): Promise<void> {
    const ok = await isActivePractitioner(
      this.tenancyContext.manager,
      this.tenancyContext.tenantId,
      userId,
    );
    if (!ok) {
      throw new BadRequestException(
        'El profesional responsable tiene que ser de esta clínica, estar activo y pasar consulta',
      );
    }
  }

  async suggest(
    patientId: string,
    visitDate: Date,
    viewer: Viewer,
  ): Promise<PractitionerSuggestion> {
    const fromAppointment = await this.appointmentPractitioner(
      patientId,
      visitDate,
    );
    if (fromAppointment) {
      return { practitionerId: fromAppointment, source: 'cita' };
    }
    if (passesConsultation(viewer)) {
      return { practitionerId: viewer.userId, source: 'usuario' };
    }
    return { practitionerId: null, source: null };
  }

  // Quienes pueden ser responsables ahora: activos y que pasan consulta. Los
  // nombres de los compañeros no son datos de salud; el profesional los
  // necesita para poder elegir a otro (GET /users no está abierto a su rol).
  async options(): Promise<ResponsibleOption[]> {
    return (await this.tenancyContext.manager.query(
      `SELECT u.id, u.first_name AS "firstName", u.last_name AS "lastName",
              u.honorific
         FROM iam.users u
        WHERE u.tenant_id = $1 AND u.active = true
          AND ${passesConsultationSql('u')}
        ORDER BY u.first_name, u.last_name`,
      [this.tenancyContext.tenantId],
    )) as ResponsibleOption[];
  }

  // Para guardar una consulta firmada (alta directa o firma de un borrador).
  async resolve(
    patientId: string,
    visitDate: Date,
    viewer: Viewer,
    chosen: string | null | undefined,
  ): Promise<string> {
    if (chosen) {
      await this.assertCanBeResponsible(chosen);
      return chosen;
    }
    const { practitionerId } = await this.suggest(patientId, visitDate, viewer);
    if (!practitionerId) {
      throw new BadRequestException(
        'Elige el profesional responsable de la consulta',
      );
    }
    return practitionerId;
  }

  // La cita del paciente ese día de la clínica (Europe/Madrid) más cercana a la
  // hora de la consulta, sin contar anuladas ni no presentadas, y solo si su
  // profesional sigue pasando consulta. appointments tiene RLS; iam.users no,
  // por eso se cruza también por tenant_id.
  private async appointmentPractitioner(
    patientId: string,
    visitDate: Date,
  ): Promise<string | null> {
    const rows = (await this.tenancyContext.manager.query(
      `SELECT a.practitioner_id
         FROM public.appointments a
         JOIN iam.users u
           ON u.id = a.practitioner_id AND u.tenant_id = a.tenant_id
        WHERE a.patient_id = $1
          AND a.deleted_at IS NULL
          AND a.status NOT IN ('cancelled', 'no_show')
          AND (a.scheduled_at AT TIME ZONE 'Europe/Madrid')::date
              = ($2::timestamptz AT TIME ZONE 'Europe/Madrid')::date
          AND u.active = true
          AND ${passesConsultationSql('u')}
        ORDER BY abs(extract(epoch FROM a.scheduled_at - $2::timestamptz))
        LIMIT 1`,
      [patientId, visitDate.toISOString()],
    )) as { practitioner_id: string }[];
    return rows[0]?.practitioner_id ?? null;
  }
}
