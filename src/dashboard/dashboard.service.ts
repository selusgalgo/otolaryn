import { Injectable } from '@nestjs/common';
import { Appointment } from '../appointments/entities/appointment.entity';
import { ClinicalEntry } from '../clinical-entries/entities/clinical-entry.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { User, type Honorific } from '../iam/entities/user.entity';
import { Patient } from '../patients/entities/patient.entity';
import { TenancyContext } from '../tenancy/tenancy-context';

export interface TodayDashboard {
  // Omitted entirely (not just empty) for a profesional whose Agenda
  // access an admin has turned off — see AgendaAccessGuard. Losing the
  // Agenda module has to mean losing this too, or Inicio would just
  // quietly show the same citas the module itself now refuses.
  appointments: Appointment[] | null;
  // Omitted entirely (not just empty) for recepcion — that role has no
  // access to clinical content at all.
  clinicalEntries: TodayClinicalEntry[] | null;
  // Borradores de consulta pendientes (ver ClinicalEntryDraftsService), con el
  // profesional responsable (para agruparlos) y quién los escribe; null para
  // recepción, que no los ve nunca.
  drafts: PendingDraft[] | null;
  // Cuándo se vio por última vez a cada paciente con cita ese día (null si no
  // tiene consultas anteriores), por id de paciente. Null para recepción, que
  // no ve nada clínico, y para quien no tiene Agenda.
  lastVisits: Record<string, string | null> | null;
}

// Con el nombre del paciente, para que Inicio no tenga que pedir la ficha de
// cada uno (pedirla queda en el registro de accesos como si se hubiera
// abierto). Null si el paciente está dado de baja.
export type TodayClinicalEntry = ClinicalEntry & { patientName: string | null };

export type PendingDraft = TodayClinicalEntry & {
  authorName: string | null;
  authorHonorific: Honorific | null;
  practitionerName: string | null;
  practitionerHonorific: Honorific | null;
};

const PATIENT_NAME =
  "NULLIF(TRIM(CONCAT(patient.firstName, ' ', patient.lastName)), '')";

@Injectable()
export class DashboardService {
  constructor(private readonly tenancyContext: TenancyContext) {}

  // No explicit WHERE tenant_id anywhere here on purpose: RLS is what must
  // filter this, not application code remembering to. The professional
  // filter below is an *additional* condition on top of that, never a
  // substitute for it.
  async getToday(
    user: CurrentUserPayload,
    date: string,
  ): Promise<TodayDashboard> {
    // El día de la clínica (Europe/Madrid), no el día UTC: antes iba de
    // 00:00Z a 23:59Z, es decir, de la 1:00 (2:00 en verano) de ese día a la
    // misma hora del siguiente.
    const dayStart =
      "CAST(:date AS date)::timestamp AT TIME ZONE 'Europe/Madrid'";
    const nextDay =
      "(CAST(:date AS date) + 1)::timestamp AT TIME ZONE 'Europe/Madrid'";

    const hasAgendaAccess = user.role !== 'profesional' || user.agendaAccess;
    let appointments: Appointment[] | null = null;

    if (hasAgendaAccess) {
      const appointmentsQb = this.tenancyContext.manager
        .getRepository(Appointment)
        .createQueryBuilder('a')
        .where(`a.scheduledAt >= ${dayStart} AND a.scheduledAt < ${nextDay}`, {
          date,
        })
        .orderBy('a.scheduledAt', 'ASC');

      // profesional: only their own agenda (plus unassigned slots, which
      // shouldn't exist going forward now that practitionerId is required
      // on create, but old data may still have some). admin/recepcion:
      // the whole clinic's agenda for the day.
      if (user.role === 'profesional') {
        appointmentsQb.andWhere(
          '(a.practitionerId IS NULL OR a.practitionerId = :userId)',
          { userId: user.userId },
        );
      }

      appointments = await appointmentsQb.getMany();
    }

    if (user.role === 'recepcion') {
      return {
        appointments,
        clinicalEntries: null,
        drafts: null,
        lastVisits: null,
      };
    }

    const clinicalEntriesQb = this.tenancyContext.manager
      .getRepository(ClinicalEntry)
      .createQueryBuilder('c')
      .leftJoin(Patient, 'patient', 'patient.id = c.patientId')
      .addSelect(PATIENT_NAME, 'patientName')
      .where(`c.visitDate >= ${dayStart} AND c.visitDate < ${nextDay}`, {
        date,
      })
      // Los borradores no son consultas del día: van aparte, en `drafts`.
      .andWhere("c.status <> 'borrador'")
      .orderBy('c.visitDate', 'DESC');

    // profesional: las que escribió o de las que es responsable. admin: todas
    // las del día (visibilidad completa de la clínica).
    if (user.role === 'profesional') {
      clinicalEntriesQb.andWhere(
        '(c.authorUserId = :userId OR c.practitionerUserId = :userId)',
        { userId: user.userId },
      );
    }

    const today = await clinicalEntriesQb.getRawAndEntities();
    const clinicalEntries: TodayClinicalEntry[] = today.entities.map(
      (entry, i) => ({
        ...entry,
        patientName: (today.raw[i] as { patientName: string | null })
          .patientName,
      }),
    );

    // Borradores pendientes (de cualquier día), todos: con contenido no caducan
    // y tienen que seguir a la vista hasta que se firmen o se descarten. El
    // profesional ve los que escribe o de los que es responsable; el
    // administrador, todos los de la clínica agrupados por profesional
    // responsable (los que aún no tienen, al final). Dentro de cada grupo, el
    // más antiguo primero (el que más tiempo lleva esperando).
    const draftsQb = this.tenancyContext.manager
      .getRepository(ClinicalEntry)
      .createQueryBuilder('c')
      .leftJoin(
        User,
        'author',
        'author.id = c.authorUserId AND author.tenantId = c.tenantId',
      )
      .addSelect(
        "NULLIF(TRIM(CONCAT(author.firstName, ' ', author.lastName)), '')",
        'authorName',
      )
      .addSelect('author.honorific', 'authorHonorific')
      .leftJoin(
        User,
        'practitioner',
        'practitioner.id = c.practitionerUserId AND practitioner.tenantId = c.tenantId',
      )
      .addSelect(
        "NULLIF(TRIM(CONCAT(practitioner.firstName, ' ', practitioner.lastName)), '')",
        'practitionerName',
      )
      .addSelect('practitioner.honorific', 'practitionerHonorific')
      .leftJoin(Patient, 'patient', 'patient.id = c.patientId')
      .addSelect(PATIENT_NAME, 'patientName')
      .where("c.status = 'borrador'")
      .orderBy('practitioner.firstName', 'ASC', 'NULLS LAST')
      .addOrderBy('practitioner.lastName', 'ASC', 'NULLS LAST')
      .addOrderBy('c.practitionerUserId', 'ASC', 'NULLS LAST')
      .addOrderBy('c.draftUpdatedAt', 'ASC');
    if (user.role === 'profesional') {
      draftsQb.andWhere(
        '(c.authorUserId = :userId OR c.practitionerUserId = :userId)',
        { userId: user.userId },
      );
    }
    const { entities, raw } = await draftsQb.getRawAndEntities();
    const drafts: PendingDraft[] = entities.map((entry, i) => {
      const row = raw[i] as {
        patientName: string | null;
        authorName: string | null;
        authorHonorific: Honorific | null;
        practitionerName: string | null;
        practitionerHonorific: Honorific | null;
      };
      return {
        ...entry,
        patientName: row.patientName,
        authorName: row.authorName,
        authorHonorific: row.authorHonorific,
        practitionerName: row.practitionerName,
        practitionerHonorific: row.practitionerHonorific,
      };
    });

    return {
      appointments,
      clinicalEntries,
      drafts,
      lastVisits: appointments && (await this.lastVisits(appointments, date)),
    };
  }

  // La última consulta anterior a ese día, de cualquier profesional: es la
  // misma que se ve en la ficha. Los borradores no cuentan como visita.
  private async lastVisits(
    appointments: Appointment[],
    date: string,
  ): Promise<Record<string, string | null>> {
    const patientIds = [...new Set(appointments.map((a) => a.patientId))];
    if (patientIds.length === 0) return {};
    const rows = await this.tenancyContext.manager
      .getRepository(ClinicalEntry)
      .createQueryBuilder('c')
      .select('c.patientId', 'patientId')
      .addSelect('MAX(c.visitDate)', 'visitDate')
      .where('c.patientId IN (:...patientIds)', { patientIds })
      .andWhere("c.status <> 'borrador'")
      .andWhere(
        "c.visitDate < CAST(:date AS date)::timestamp AT TIME ZONE 'Europe/Madrid'",
        { date },
      )
      .groupBy('c.patientId')
      .getRawMany<{ patientId: string; visitDate: Date }>();
    const byPatient = new Map(
      rows.map((row) => [row.patientId, row.visitDate.toISOString()]),
    );
    return Object.fromEntries(
      patientIds.map((id) => [id, byPatient.get(id) ?? null]),
    );
  }
}
