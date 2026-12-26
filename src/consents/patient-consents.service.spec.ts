import { PatientConsentsService } from './patient-consents.service';

// Una conexión de pg atiende una consulta cada vez: si llega otra antes de que
// acabe la anterior, pg avisa (y en pg@9 fallará). Este doble falla ya.
function oneQueryAtATime() {
  let busy = false;
  const calls: string[] = [];
  return {
    calls,
    run<T>(label: string, result: T): Promise<T> {
      if (busy) {
        return Promise.reject(new Error(`${label}: otra consulta en marcha`));
      }
      busy = true;
      calls.push(label);
      return new Promise((resolve) =>
        setImmediate(() => {
          busy = false;
          resolve(result);
        }),
      );
    },
  };
}

const RECEPTION = { userId: 'u1', role: 'recepcion' } as never;

describe('PatientConsentsService.listForPatient', () => {
  it('no pide los textos mientras las firmas siguen en marcha en la misma conexión', async () => {
    const connection = oneQueryAtATime();
    const signed = {
      id: 'c1',
      templateId: 't1',
      kind: 'informativa',
      revokedAt: null,
    };
    const notice = {
      id: 't1',
      kind: 'informativa',
      title: 'Protección de datos',
      body: 'Texto',
      version: 1,
    };
    const service = new PatientConsentsService(
      {
        manager: {
          getRepository: () => ({
            find: () => connection.run('firmas', [signed]),
          }),
        },
      } as never,
      { findOne: () => connection.run('paciente', {}) } as never,
      { listActive: () => connection.run('textos', [notice]) } as never,
    );

    const view = await service.listForPatient('p1', RECEPTION);

    expect(connection.calls).toEqual(['paciente', 'firmas', 'textos']);
    expect(view.privacyNotice).toBe('signed');
    expect(view.templates).toEqual([notice]);
    expect(view.consents.map((c) => [c.id, c.templateId])).toEqual([
      ['c1', 't1'],
    ]);
  });
});
