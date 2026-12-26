import { ForbiddenException, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import {
  Appointment,
  OPEN_APPOINTMENT_STATUSES,
} from '../appointments/entities/appointment.entity';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { passesConsultation } from '../iam/practitioner.util';
import { TenancyContext } from '../tenancy/tenancy-context';
import { ClinicalEntry } from './entities/clinical-entry.entity';

type Signer = Pick<CurrentUserPayload, 'userId' | 'role' | 'staffFunction'>;

// La firma de una consulta (fase 2). Firma solo su profesional responsable,
// con su propia cuenta, y solo si pasa consulta (Profesional, o Administrador
// con «Pasa consulta»). Ser administrador no permite firmar consultas de
// otros. Al firmar, la consulta queda cerrada con fecha y hora, y la cita de
// la que sale pasa a «Completada» en la misma transacción (cada petición va
// en una: runInTenantTransaction).
@Injectable()
export class ClinicalEntrySigningService {
  constructor(private readonly tenancyContext: TenancyContext) {}

  // Primera comprobación, antes de resolver el responsable: así quien no pasa
  // consulta recibe este motivo y no un error sobre el profesional elegido.
  assertSignerPassesConsultation(signer: Signer): void {
    if (!passesConsultation(signer)) {
      throw new ForbiddenException(
        'Solo puede firmar una consulta quien pasa consulta',
      );
    }
  }

  assertCanSign(practitionerUserId: string | null, signer: Signer): void {
    this.assertSignerPassesConsultation(signer);
    if (practitionerUserId !== signer.userId) {
      throw new ForbiddenException(
        'Solo el profesional responsable puede firmar esta consulta, con su propia cuenta',
      );
    }
  }

  // Marca la consulta como firmada (sin guardarla: lo hace quien llama) y
  // completa su cita. Comprueba antes quién firma.
  async sign(entry: ClinicalEntry, signer: Signer): Promise<void> {
    this.assertCanSign(entry.practitionerUserId, signer);
    entry.status = 'firmada';
    entry.signedAt = new Date();
    entry.signedByUserId = signer.userId;
    entry.draftUpdatedAt = null;
    if (entry.appointmentId) {
      // Solo una cita sin cerrar pasa a completada: si mientras tanto se
      // canceló o se marcó como no presentada, se respeta.
      await this.tenancyContext.manager
        .getRepository(Appointment)
        .update(
          { id: entry.appointmentId, status: In(OPEN_APPOINTMENT_STATUSES) },
          { status: 'completed' },
        );
    }
  }
}
