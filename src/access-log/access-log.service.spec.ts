import { AccessLogService } from './access-log.service';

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

const ROW = { id: 'l1', action: 'ficha', patientId: 'p1' };

describe('AccessLogService.list', () => {
  it('no lanza el recuento mientras la lista sigue en marcha en la misma conexión', async () => {
    const connection = oneQueryAtATime();
    const service = new AccessLogService({
      tenantId: 't1',
      manager: {
        query: (sql: string) =>
          sql.includes('count(*)')
            ? connection.run('recuento', [{ total: 1 }])
            : connection.run('lista', [ROW]),
      },
    } as never);

    await expect(service.list({ page: 1, pageSize: 50 })).resolves.toEqual({
      data: [ROW],
      total: 1,
      page: 1,
      pageSize: 50,
    });
    expect(connection.calls).toEqual(['lista', 'recuento']);
  });
});
