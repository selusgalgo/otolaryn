import { whatsappMetaPayload } from './whatsapp-meta-payload';

describe('whatsappMetaPayload', () => {
  it('presenta las horas de los huecos y las opciones de navegación', () => {
    const id = '32d948bd-874b-4f84-a163-e1bc7f759ce4';
    const result = whatsappMetaPayload('34600000001', 'Elige una hora', {
      kind: 'slots',
      options: [{ id: `S:${id}:2026-11-24T09:00:00.000Z`, title: '10:00' }],
      hasMore: true,
    });
    expect(JSON.stringify(result)).toContain('10:00');
    expect(JSON.stringify(result)).toContain('Más horarios');
    expect(JSON.stringify(result)).toContain('Otra fecha');
  });
  it('no envía como opción interactiva un identificador ajeno al menú', () => {
    const result = whatsappMetaPayload('34600000001', 'Elige', {
      kind: 'professionals',
      options: [{ id: 'otro', title: 'Test' }],
    });
    expect(result.type).toBe('text');
  });

  const rows = (result: Record<string, unknown>) =>
    (
      result as {
        interactive: {
          action: { sections: { rows: Record<string, string>[] }[] };
        };
      }
    ).interactive.action.sections[0].rows;

  it('el menú de bienvenida ofrece una sola reserva cuando no hay Flow completo', () => {
    const result = whatsappMetaPayload('34600000001', 'Hola', {
      kind: 'main',
      options: [
        { id: 'CITA', title: 'Reservar cita' },
        { id: 'RECEPCIÓN', title: 'Recepción' },
      ],
    });
    expect(rows(result)).toEqual([
      { id: 'CITA', title: 'Reservar cita' },
      { id: 'RECEPCIÓN', title: 'Recepción' },
    ]);
  });

  it('el menú de bienvenida distingue la reserva rápida de la detallada', () => {
    const result = whatsappMetaPayload('34600000001', 'Hola', {
      kind: 'main',
      options: [
        { id: 'CITA', title: 'Reservar cita' },
        { id: 'CITA COMPLETA', title: 'Reserva con detalle' },
        { id: 'CANCELAR CITA', title: 'Cancelar cita' },
        { id: 'CAMBIAR CITA', title: 'Cambiar cita' },
        { id: 'RECEPCIÓN', title: 'Recepción' },
      ],
    });
    expect(result.type).toBe('interactive');
    const list = rows(result);
    expect(list).toHaveLength(5);
    expect(list[0]).toMatchObject({ id: 'CITA', title: 'Reserva rápida' });
    expect(list[0].description).toBeTruthy();
    expect(list[1]).toMatchObject({
      id: 'CITA COMPLETA',
      title: 'Reserva con detalle',
    });
    for (const row of list) {
      expect(row.title.length).toBeLessThanOrEqual(24);
      if (row.description)
        expect(row.description.length).toBeLessThanOrEqual(72);
    }
  });
});
