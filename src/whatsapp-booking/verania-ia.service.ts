import {
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { from } from 'rxjs';
import { DataSource } from 'typeorm';
import { AppointmentsService } from '../appointments/appointments.service';
import { PENDING_APPOINTMENT_STATUSES } from '../appointments/entities/appointment.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { InsuranceService } from '../insurance/insurance.service';
import { Patient } from '../patients/entities/patient.entity';
import { PatientsService } from '../patients/patients.service';
import { runInTenantTransaction } from '../tenancy/run-in-tenant-transaction';
import { TenancyContext } from '../tenancy/tenancy-context';
import {
  VeraniaBookingDto,
  VeraniaCancelDto,
  VeraniaPractitionersDto,
  VeraniaReplyDto,
  VeraniaSenderDto,
  VeraniaSlotsDto,
  VeraniaTypingDto,
} from './verania-ia.dto';
import {
  appointmentNote,
  canonicalPhone,
  dayLabel,
  e164,
  isConfirmation,
  isValidSpanishPhone,
  madridDate,
  madridIso,
  matchVisitType,
  parseSlotStart,
  pickSlots,
  sameName,
  splitFullName,
  VisitKind,
} from './verania-ia.helpers';
import { WhatsappBookingService } from './whatsapp-booking.service';
import { WhatsappCredentialCrypto } from './whatsapp-credential-crypto';
import { sendGraphMessage, showTyping } from './whatsapp-graph';
import { whatsappMetaPayload } from './whatsapp-meta-payload';

const failure = (error: string, mensaje: string, extra = {}) => ({
  ok: false as const,
  error,
  mensaje,
  ...extra,
});

const WHATSAPP_ACTOR = (tenantId: string): CurrentUserPayload => ({
  userId: '00000000-0000-4000-8000-000000000000',
  tenantId,
  role: 'recepcion',
  firstName: 'Integración',
  lastName: 'WhatsApp',
  agendaAccess: true,
  honorific: 'Dr.',
  staffFunction: null,
});

/**
 * Data the «Verania» AI assistant (n8n + Gemini) needs to book by WhatsApp.
 * The model only converses: every professional, slot and appointment comes
 * from here, and the rules that matter (real free slots, explicit «yes»,
 * patient identity by the verified WhatsApp number) are enforced here too.
 *
 * The patient is identified by the WhatsApp number the message came from,
 * which WhatsApp itself verifies, so no date of birth is asked.
 */
@Injectable()
export class VeraniaIaService {
  constructor(
    private readonly database: DataSource,
    private readonly tenancy: TenancyContext,
    private readonly config: ConfigService,
    private readonly booking: WhatsappBookingService,
    private readonly patients: PatientsService,
    private readonly insurance: InsuranceService,
    private readonly appointments: AppointmentsService,
  ) {}

  /** Runs the operation inside the clinic that owns the WhatsApp number. */
  private async inClinic<T>(
    phoneNumberId: string,
    operation: (tenantId: string) => Promise<T>,
  ): Promise<T> {
    const [route] = await this.database.query<{ tenant_id: string | null }[]>(
      'SELECT iam.whatsapp_connection_tenant($1) AS tenant_id',
      [phoneNumberId],
    );
    const tenantId = route?.tenant_id;
    const demoTenant =
      this.config.get<string>('WHATSAPP_ROUTER_DEMO_TENANT_ID')?.trim() ?? '';
    if (!tenantId || (demoTenant && tenantId !== demoTenant))
      throw new ForbiddenException();
    return (await runInTenantTransaction(
      this.database,
      this.tenancy,
      tenantId,
      { handle: () => from(operation(tenantId)) },
      { whatsappTenantConnection: true },
    )) as T;
  }

  private async visitType(kind?: VisitKind) {
    if (!kind) return undefined;
    const settings = await this.booking.clinicSettings();
    return matchVisitType(settings.features.visitTypes, kind);
  }

  private async practitionerList(kind?: VisitKind) {
    const type = await this.visitType(kind);
    const people = await this.booking.practitioners(type?.id);
    if (!people.length) return { type, people: [] };
    const rows = await this.tenancy.manager.query<
      { id: string; honorific: string; name: string }[]
    >(
      `SELECT id, honorific, trim(concat(first_name, ' ', last_name)) AS name
       FROM iam.users WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [this.tenancy.tenantId, people.map((person) => person.id)],
    );
    return {
      type,
      people: rows
        .map((row) => ({
          id: row.id,
          nombre: `${row.honorific} ${row.name}`.trim(),
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    };
  }

  /**
   * Weekdays and shifts each professional usually works, for the model to
   * explain. Date-bound shifts (period_id) are left out: the real slots already
   * take them into account.
   */
  private async schedules(ids: string[]) {
    const days = [
      'lunes',
      'martes',
      'miércoles',
      'jueves',
      'viernes',
      'sábado',
      'domingo',
    ];
    const rows = await this.tenancy.manager.query<
      {
        userId: string | null;
        weekday: number;
        startTime: string;
        endTime: string;
      }[]
    >(
      `SELECT p.user_id AS "userId", p.weekday, p.start_time AS "startTime", p.end_time AS "endTime"
       FROM iam.practitioner_hours p WHERE p.tenant_id = $1 AND p.user_id = ANY($2::uuid[]) AND p.period_id IS NULL
       UNION ALL
       SELECT NULL, h.weekday, h.start_time, h.end_time
       FROM iam.clinic_hours h WHERE h.tenant_id = $1`,
      [this.tenancy.tenantId, ids],
    );
    return (id: string) => {
      const own = rows.filter((row) => row.userId === id);
      const hours = own.length ? own : rows.filter((row) => !row.userId);
      return {
        dias: [...new Set(hours.map((row) => row.weekday))]
          .sort()
          .map((day) => days[day]),
        turnos: [
          ...(hours.some((row) => row.startTime < '14:00:00')
            ? ['manana']
            : []),
          ...(hours.some((row) => row.endTime > '14:00:00') ? ['tarde'] : []),
        ],
      };
    };
  }

  private async patientsByPhone(phone: string): Promise<Patient[]> {
    const canonical = canonicalPhone(phone);
    const suffix = canonical.slice(-9);
    const matches = await this.tenancy.manager
      .getRepository(Patient)
      .createQueryBuilder('p')
      .where(
        "(regexp_replace(p.phone, '[^0-9]', '', 'g') LIKE :suffix OR regexp_replace(COALESCE(p.phone2, ''), '[^0-9]', '', 'g') LIKE :suffix)",
        { suffix: `%${suffix}` },
      )
      .getMany();
    return matches.filter((patient) =>
      [patient.phone ?? '', patient.phone2 ?? ''].some(
        (value) => canonicalPhone(value) === canonical,
      ),
    );
  }

  /** Insurers the clinic still works with; the deactivated ones stay on record. */
  private async activeInsurers() {
    return (await this.insurance.findAll()).filter((entity) => entity.active);
  }

  private async insuranceNames() {
    const all = await this.insurance.findAll();
    return new Map(all.map((entity) => [entity.id, entity.name]));
  }

  async listPractitioners(dto: VeraniaPractitionersDto) {
    return this.inClinic(dto.phoneNumberId, async () => {
      const { people } = await this.practitionerList(dto.tipo);
      if (!people.length)
        return failure(
          'SIN_PROFESIONALES',
          'Ahora mismo no hay profesionales con cita por WhatsApp; que llame a recepción.',
        );
      const schedule = await this.schedules(people.map((person) => person.id));
      return {
        ok: true as const,
        profesionales: people.map((person) => ({
          ...person,
          ...schedule(person.id),
        })),
      };
    });
  }

  async listInsurers(dto: { phoneNumberId: string }) {
    return this.inClinic(dto.phoneNumberId, async () => ({
      ok: true as const,
      aseguradoras: (await this.activeInsurers()).map((entity) => ({
        id: entity.id,
        nombre: entity.name,
      })),
    }));
  }

  async findPatient(dto: VeraniaSenderDto) {
    return this.inClinic(dto.phoneNumberId, async () => {
      const matches = await this.patientsByPhone(dto.telefonoWhatsapp);
      if (!matches.length) return { ok: true as const, existe: false };
      const names = await this.insuranceNames();
      return {
        ok: true as const,
        existe: true,
        pacientes: matches.slice(0, 5).map((patient) => ({
          nombre: `${patient.firstName} ${patient.lastName}`.trim(),
          aseguradora: patient.insuranceEntityId
            ? (names.get(patient.insuranceEntityId) ?? null)
            : null,
        })),
      };
    });
  }

  async findSlots(dto: VeraniaSlotsDto) {
    return this.inClinic(dto.phoneNumberId, async () => {
      const { type, people } = await this.practitionerList(dto.tipo);
      const wanted =
        dto.profesionalId === 'ANY'
          ? people
          : people.filter((person) => person.id === dto.profesionalId);
      if (!wanted.length)
        return failure(
          'PROFESIONAL_NO_DISPONIBLE',
          'Ese profesional no admite citas por WhatsApp. Ofrece uno de la lista.',
          { profesionales: people },
        );
      const today = madridDate(new Date());
      const fromDate = dto.desde && dto.desde > today ? dto.desde : today;
      const days = dto.dias ?? 7;
      const all = [];
      for (const person of wanted) {
        const slots = await this.booking.upcomingSlots(person.id, type?.id);
        all.push(
          ...slots.map((slot) => ({
            practitionerId: person.id,
            practitioner: person.nombre,
            at: new Date(slot.scheduledAt),
          })),
        );
      }
      const huecos = pickSlots(all, {
        from: fromDate,
        days,
        shift: dto.turno ?? 'cualquiera',
        near: dto.hora,
      });
      const next = new Date(`${fromDate}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + days);
      const siguienteDesde = next.toISOString().slice(0, 10);
      if (!huecos.length)
        return {
          ok: true as const,
          huecos,
          siguienteDesde,
          mensaje:
            'No hay huecos con esos criterios en esas fechas. Prueba con más fechas, otro turno u otro profesional.',
        };
      return { ok: true as const, huecos, siguienteDesde };
    });
  }

  async book(dto: VeraniaBookingDto) {
    if (!isConfirmation(dto.ultimoMensajePaciente))
      return failure(
        'FALTA_CONFIRMACION',
        'El paciente aún no ha confirmado. Envía el resumen y pregunta «¿Confirmo la cita?».',
      );
    const name = splitFullName(dto.nombre);
    if (!name)
      return failure(
        'NOMBRE_INCOMPLETO',
        'Falta al menos un apellido. Pide nombre y apellidos.',
      );
    if (
      !isValidSpanishPhone(dto.telefono) &&
      !/^\+[1-9]\d{7,14}$/.test(dto.telefono.replace(/\s/g, ''))
    )
      return failure('TELEFONO_NO_VALIDO', 'Ese teléfono no parece válido.');
    const reason = dto.motivo.trim();
    if (!reason)
      return failure('FALTA_MOTIVO', 'Pide el motivo de la consulta.');
    const instant = parseSlotStart(dto.inicio);
    if (Number.isNaN(instant.getTime()))
      return failure('HORA_NO_VALIDA', 'Usa un hueco de buscar_huecos.');

    return this.inClinic(dto.phoneNumberId, async (tenantId) => {
      const { type, people } = await this.practitionerList(dto.tipo);
      const practitioner = people.find(
        (person) => person.id === dto.profesionalId,
      );
      if (!practitioner)
        return failure(
          'PROFESIONAL_NO_DISPONIBLE',
          'Ese profesional no admite citas por WhatsApp.',
          { profesionales: people },
        );
      // Free slots right now (busy ones excluded). Checked before writing
      // anything, so a taken slot can be answered with alternatives.
      const free = await this.booking.upcomingSlots(practitioner.id, type?.id);
      const alternatives = () =>
        pickSlots(
          free.map((slot) => ({
            practitionerId: practitioner.id,
            practitioner: practitioner.nombre,
            at: new Date(slot.scheduledAt),
          })),
          {
            from: madridDate(instant),
            days: 7,
            shift: 'cualquiera',
            near: madridIso(instant).slice(11, 16),
          },
        );
      if (
        !free.some(
          (slot) => new Date(slot.scheduledAt).getTime() === instant.getTime(),
        )
      )
        return failure('HUECO_OCUPADO', 'Esa hora ya no está libre.', {
          alternativas: alternatives(),
        });
      let candidate: { durationMinutes: number };
      try {
        candidate = await this.booking.bookingCandidate(
          practitioner.id,
          instant,
          type?.id,
        );
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
        return failure('HUECO_OCUPADO', 'Esa hora ya no está libre.', {
          alternativas: alternatives(),
        });
      }

      const insurer = (await this.activeInsurers()).find(
        (entity) => entity.id === dto.aseguradoraId,
      );
      let insuranceEntityId: string | null = null;
      let insurance = dto.aseguradoraTexto?.trim() || 'No indicada';
      if (dto.aseguradoraId === 'NINGUNA') insurance = 'Privado';
      else if (insurer) {
        insuranceEntityId = insurer.id;
        insurance = insurer.name;
      }

      // Serialise bookings from the same number (patient lookup + creation).
      const whatsapp = canonicalPhone(dto.telefonoWhatsapp);
      await this.tenancy.manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`whatsapp-patient:${tenantId}:${whatsapp}`],
      );
      const matches = await this.patientsByPhone(dto.telefonoWhatsapp);
      let patient = matches.find((candidatePatient) =>
        sameName(candidatePatient, name),
      );
      if (patient) {
        if (
          insuranceEntityId &&
          patient.insuranceEntityId !== insuranceEntityId
        ) {
          await this.tenancy.manager
            .getRepository(Patient)
            .update({ id: patient.id }, { insuranceEntityId });
        }
      } else {
        const contact = e164(dto.telefono);
        patient = await this.patients.create(
          {
            firstName: name.firstName,
            lastName: name.lastName,
            phone: contact,
            ...(canonicalPhone(contact) !== whatsapp
              ? { phone2: e164(dto.telefonoWhatsapp) }
              : {}),
            ...(insuranceEntityId ? { insuranceEntityId } : {}),
          },
          'whatsapp',
        );
      }

      const notes = appointmentNote({
        kind: dto.tipo,
        reason,
        insurance,
        contactPhone: e164(dto.telefono),
        sharedPhone: matches.length > 0 && !matches.includes(patient),
      });
      const reminderPhone = e164(dto.telefonoWhatsapp);
      let appointment: { id: string; scheduledAt: Date | string };
      try {
        appointment = await this.appointments.create(
          patient.id,
          {
            practitionerId: practitioner.id,
            scheduledAt: instant.toISOString(),
            durationMinutes: candidate.durationMinutes,
            notes,
          },
          WHATSAPP_ACTOR(tenantId),
          `verania:${whatsapp}:${practitioner.id}:${instant.toISOString()}`,
          'whatsapp',
          { visitTypeId: type?.id, reminderPhone },
        );
      } catch (error) {
        // A conflict here (someone took the slot a moment ago) aborts the
        // transaction, so no further query: ask the model to search again.
        const code = (error as { code?: string }).code;
        if (error instanceof ConflictException || code === '23P01')
          return failure(
            'HUECO_OCUPADO',
            'Esa hora se acaba de ocupar. Vuelve a buscar huecos cercanos y ofrécelos.',
          );
        throw error;
      }
      await this.tenancy.manager.query(
        `UPDATE public.appointments
         SET whatsapp_visit_type = COALESCE(whatsapp_visit_type, $2),
             whatsapp_reminder_phone = COALESCE(whatsapp_reminder_phone, $4)
         WHERE tenant_id = $1 AND id = $3`,
        [tenantId, type?.id ?? null, appointment.id, reminderPhone],
      );
      await this.booking.recordActivity(appointment.id, 'booked');
      const at = new Date(appointment.scheduledAt);
      return {
        ok: true as const,
        cita: {
          id: appointment.id,
          inicio: madridIso(at),
          dia: dayLabel(at),
          hora: madridIso(at).slice(11, 16),
          profesional: practitioner.nombre,
          paciente: `${patient.firstName} ${patient.lastName}`,
        },
      };
    });
  }

  async listAppointments(dto: VeraniaSenderDto) {
    return this.inClinic(dto.phoneNumberId, async () => {
      const ids = (await this.patientsByPhone(dto.telefonoWhatsapp)).map(
        (patient) => patient.id,
      );
      if (!ids.length) return { ok: true as const, citas: [] };
      const rows = await this.tenancy.manager.query<
        {
          id: string;
          scheduledAt: Date;
          practitioner: string;
          patient: string;
          cancellable: boolean;
        }[]
      >(
        `SELECT a.id, a.scheduled_at AS "scheduledAt",
           trim(concat(u.honorific, ' ', u.first_name, ' ', u.last_name)) AS practitioner,
           trim(concat(p.first_name, ' ', p.last_name)) AS patient,
           (a.booking_source = 'whatsapp' AND COALESCE(s.platform_enabled AND s.cancellation_enabled, false)
             AND a.scheduled_at >= statement_timestamp() + make_interval(hours => COALESCE(s.cancellation_notice_hours, 0))) AS cancellable
         FROM public.appointments a
         JOIN iam.users u ON u.id = a.practitioner_id AND u.tenant_id = a.tenant_id
         JOIN public.patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
         LEFT JOIN iam.whatsapp_booking_settings s ON s.tenant_id = a.tenant_id
         WHERE a.tenant_id = $1 AND a.patient_id = ANY($2::uuid[])
           AND a.status = ANY($3::text[]) AND a.deleted_at IS NULL
           AND a.scheduled_at > statement_timestamp()
         ORDER BY a.scheduled_at LIMIT 10`,
        [this.tenancy.tenantId, ids, PENDING_APPOINTMENT_STATUSES],
      );
      return {
        ok: true as const,
        citas: rows.map((row) => ({
          id: row.id,
          dia: dayLabel(new Date(row.scheduledAt)),
          hora: madridIso(new Date(row.scheduledAt)).slice(11, 16),
          profesional: row.practitioner,
          paciente: row.patient,
          cancelable: row.cancellable,
        })),
      };
    });
  }

  async cancel(dto: VeraniaCancelDto) {
    if (!isUUID(dto.citaId))
      return failure('CITA_NO_ENCONTRADA', 'Usa un id de consultar_citas.');
    return this.inClinic(dto.phoneNumberId, async () => {
      const ids = (await this.patientsByPhone(dto.telefonoWhatsapp)).map(
        (patient) => patient.id,
      );
      // Only appointments of patients with this verified WhatsApp number,
      // booked by WhatsApp, and within the clinic's cancellation rules.
      const rows = ids.length
        ? await this.tenancy.manager.query<{ id: string }[]>(
            `WITH cancelled AS (
               UPDATE public.appointments a SET status = 'cancelled'
               FROM iam.whatsapp_booking_settings s
               WHERE a.tenant_id = $1 AND a.id = $2 AND a.patient_id = ANY($3::uuid[])
                 AND a.status = ANY($4::text[]) AND a.deleted_at IS NULL
                 AND a.booking_source = 'whatsapp' AND a.scheduled_at > statement_timestamp()
                 AND s.tenant_id = a.tenant_id AND s.platform_enabled AND s.cancellation_enabled
                 AND a.scheduled_at >= statement_timestamp() + make_interval(hours => s.cancellation_notice_hours)
               RETURNING a.id)
             SELECT id FROM cancelled`,
            [
              this.tenancy.tenantId,
              dto.citaId,
              ids,
              PENDING_APPOINTMENT_STATUSES,
            ],
          )
        : [];
      if (!rows.length) {
        const settings = await this.booking.clinicSettings();
        return failure(
          'NO_CANCELABLE',
          'Esa cita no se puede cancelar por WhatsApp; que llame a recepción.',
          { telefonoRecepcion: settings.features.receptionPhone || null },
        );
      }
      await this.booking.recordActivity(dto.citaId, 'cancelled');
      return { ok: true as const };
    });
  }

  /** The clinic's own WhatsApp access token, stored encrypted in Mederi. */
  private async clinicToken(phoneNumberId: string): Promise<string> {
    const key = this.config.get<string>('WHATSAPP_CREDENTIAL_KEY') ?? '';
    if (!/^[0-9a-f]{64}$/i.test(key)) throw new ServiceUnavailableException();
    return this.inClinic(phoneNumberId, async (tenantId) => {
      const rows = await this.tenancy.manager.query<
        { encrypted_access_token: string }[]
      >(
        `SELECT encrypted_access_token FROM public.whatsapp_tenant_connections
         WHERE tenant_id = $1 AND phone_number_id = $2 AND status = 'ready'`,
        [tenantId, phoneNumberId],
      );
      if (!rows.length) throw new ForbiddenException();
      return new WhatsappCredentialCrypto(key).decrypt(
        tenantId,
        rows[0].encrypted_access_token,
      );
    });
  }

  /**
   * Sends Verania's reply with the clinic's token, like the tenant router does,
   * so n8n never needs a copy of it.
   */
  async reply(dto: VeraniaReplyDto) {
    const token = await this.clinicToken(dto.phoneNumberId);
    const result = await sendGraphMessage(
      dto.phoneNumberId,
      token,
      whatsappMetaPayload(dto.telefonoWhatsapp.slice(1), dto.texto.trim()),
    );
    return { ok: result === 'sent', estado: result };
  }

  /** Marks the patient's message as read and shows «escribiendo…». */
  async typing(dto: VeraniaTypingDto) {
    const token = await this.clinicToken(dto.phoneNumberId);
    showTyping(dto.phoneNumberId, token, dto.messageId);
    return { ok: true as const };
  }
}
