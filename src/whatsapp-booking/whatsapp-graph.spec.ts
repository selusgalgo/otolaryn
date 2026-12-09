import { sendGraphMessage, showTyping } from './whatsapp-graph';

describe('whatsapp-graph', () => {
  afterEach(() => jest.restoreAllMocks());

  const respond = (status: number, body: unknown = {}) =>
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it('sendGraphMessage distingue enviado, rechazado e incierto', async () => {
    respond(200, { messages: [{ id: 'wamid.x' }] });
    await expect(sendGraphMessage('1', 't', {})).resolves.toBe('sent');
    respond(200, {});
    await expect(sendGraphMessage('1', 't', {})).resolves.toBe('uncertain');
    respond(400, { error: { code: 139000 } });
    await expect(sendGraphMessage('1', 't', {})).resolves.toBe('rejected');
    respond(503);
    await expect(sendGraphMessage('1', 't', {})).resolves.toBe('uncertain');
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network'));
    await expect(sendGraphMessage('1', 't', {})).resolves.toBe('uncertain');
  });

  it('showTyping marca como leído y muestra «escribiendo» solo con ids de WhatsApp', () => {
    const spy = respond(200);
    showTyping('123', 'tok', 'wamid.HBgLMzQ2MDAwMDAwMDEVAgASGBQz');
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v25.0/123/messages');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.HBgLMzQ2MDAwMDAwMDEVAgASGBQz',
      typing_indicator: { type: 'text' },
    });
    showTyping('123', 'tok', 'router-msg-1');
    showTyping('123', 'tok', 'ensayo-demo-1');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('showTyping no propaga errores', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network'));
    expect(() =>
      showTyping('123', 'tok', 'wamid.HBgLMzQ2MDAwMDAwMDEVAgASGBQz'),
    ).not.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
  });
});
