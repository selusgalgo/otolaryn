import { ConfigService } from '@nestjs/config';
import { ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppointmentsService } from '../appointments/appointments.service';
import { InsuranceService } from '../insurance/insurance.service';
import { PatientsService } from '../patients/patients.service';
import { TenancyContext } from '../tenancy/tenancy-context';
import { VeraniaIaService } from './verania-ia.service';
import { WhatsappBookingService } from './whatsapp-booking.service';

const booking = {
  phoneNumberId: '464528660086655',
  telefonoWhatsapp: '+34600000000',
  profesionalId: '2b1b8f3e-7a8a-4a3c-9b64-1f2f2c0c4d11',
  inicio: '2027-01-21T17:30:00+01:00',
  tipo: 'revision' as const,
  nombre: 'Pedro Gómez Ruiz',
  telefono: '+34600000000',
  aseguradoraId: 'NINGUNA',
  motivo: 'Dolor de oído',
};

function service(tenantForNumber: string | null, demoTenant = '') {
  const query = jest.fn().mockResolvedValue([{ tenant_id: tenantForNumber }]);
  const database = { query } as unknown as DataSource;
  const config = {
    get: (key: string) =>
      key === 'WHATSAPP_ROUTER_DEMO_TENANT_ID' ? demoTenant : undefined,
  } as ConfigService;
  return {
    query,
    verania: new VeraniaIaService(
      database,
      {} as TenancyContext,
      config,
      {} as WhatsappBookingService,
      {} as PatientsService,
      {} as InsuranceService,
      {} as AppointmentsService,
    ),
  };
}

describe('VeraniaIaService', () => {
  it('no crea la cita si el último mensaje real del paciente no es un sí', async () => {
    const { verania, query } = service('t1');
    const result = await verania.book({
      ...booking,
      ultimoMensajePaciente: 'El lunes a las 17:30, me llamo Pedro Gómez',
      confirmacionPaciente: 'Sí',
    });
    expect(result).toMatchObject({ ok: false, error: 'FALTA_CONFIRMACION' });
    expect(query).not.toHaveBeenCalled();
  });

  it('rechaza nombres sin apellido y teléfonos no válidos antes de tocar la agenda', async () => {
    const { verania, query } = service('t1');
    await expect(
      verania.book({
        ...booking,
        ultimoMensajePaciente: 'Sí',
        nombre: 'Pedro',
      }),
    ).resolves.toMatchObject({ error: 'NOMBRE_INCOMPLETO' });
    await expect(
      verania.book({
        ...booking,
        ultimoMensajePaciente: 'Sí',
        telefono: '612 34 56 7',
      }),
    ).resolves.toMatchObject({ error: 'TELEFONO_NO_VALIDO' });
    expect(query).not.toHaveBeenCalled();
  });

  it('no atiende números de WhatsApp sin clínica, ni otra clínica en la demo', async () => {
    await expect(
      service(null).verania.listInsurers({ phoneNumberId: '1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service('otra', 'demo').verania.listInsurers({ phoneNumberId: '1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
