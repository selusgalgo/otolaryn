/** Outcome of one send to the Cloud API. «rejected» means Meta answered 4xx, so nothing was sent. */
export type GraphSendResult = 'sent' | 'rejected' | 'uncertain';

const GRAPH = 'https://graph.facebook.com/v25.0';

export async function sendGraphMessage(
  phoneNumberId: string,
  token: string,
  payload: unknown,
): Promise<GraphSendResult> {
  try {
    const response = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) {
      const data = (await response.json()) as {
        messages?: { id?: unknown }[];
      };
      const id = Array.isArray(data?.messages)
        ? data.messages[0]?.id
        : undefined;
      return typeof id === 'string' && id ? 'sent' : 'uncertain';
    }
    return response.status >= 400 && response.status < 500
      ? 'rejected'
      : 'uncertain';
  } catch {
    /* The remote outcome is unknown: never retry automatically. */
    return 'uncertain';
  }
}

/**
 * Marks the patient's message as read and shows «escribiendo…» until the reply
 * is sent (at most 25 s). Best effort and never awaited: a failure must not
 * delay or break the reply. Only real WhatsApp message ids (wamid.…) qualify.
 */
export function showTyping(
  phoneNumberId: string,
  token: string,
  messageId: string,
): void {
  if (!/^wamid\.[A-Za-z0-9+/=_-]{8,300}$/.test(messageId)) return;
  void fetch(`${GRAPH}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
      typing_indicator: { type: 'text' },
    }),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => undefined);
}
