import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { from } from 'rxjs';
import { DataSource } from 'typeorm';
import { TenancyContext } from '../tenancy/tenancy-context';
import { runInTenantTransaction } from '../tenancy/run-in-tenant-transaction';
import { WhatsappConversationService } from './whatsapp-conversation.service';
import { WhatsappDeliveryService } from './whatsapp-delivery.service';
import { WhatsappCredentialCrypto } from './whatsapp-credential-crypto';
import { whatsappMetaPayload } from './whatsapp-meta-payload';
import { resolvePatientPhone } from './whatsapp-demo-bindings';
import { signFlowToken } from './whatsapp-flow-crypto';

/**
 * Messages that open the booking Flow when one is configured: CITA (also the
 * id of the «Reservar cita» button of the welcome menu) and common variants.
 */
export function opensBookingFlow(text: string): boolean {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .replace(/\s+/g, ' ')
    .trim();
  return /^(cita|nueva cita|reservar|reservar( una)? cita|quiero (una )?cita|pedir( una)? cita)$/.test(
    normalized,
  );
}

@Injectable()
export class WhatsappTenantRouterService {
  constructor(
    private readonly database: DataSource,
    private readonly tenancy: TenancyContext,
    private readonly config: ConfigService,
    private readonly conversation: WhatsappConversationService,
    private readonly deliveries: WhatsappDeliveryService,
  ) {}

  private async inTenant<T>(
    tenantId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    return (await runInTenantTransaction(
      this.database,
      this.tenancy,
      tenantId,
      { handle: () => from(operation()) },
      { whatsappTenantConnection: true },
    )) as T;
  }

  private flowPayload(to: string, flowId: string, flowToken: string) {
    const draft = this.config.get<string>('WHATSAPP_FLOW_MODE') === 'draft';
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: {
        type: 'flow',
        body: {
          text: 'Reserva tu cita en unos pasos: elige profesional, día y hora.',
        },
        footer: { text: 'Tus datos se usan solo para gestionar la cita.' },
        action: {
          name: 'flow',
          parameters: {
            flow_message_version: '3',
            flow_token: flowToken,
            flow_id: flowId,
            flow_cta: 'Reservar cita',
            flow_action: 'data_exchange',
            ...(draft ? { mode: 'draft' } : {}),
          },
        },
      },
    };
  }

  async process(input: {
    phoneNumberId: string;
    phone: string;
    messageId: string;
    text: string;
  }) {
    const { patientPhone, demoTenant } = resolvePatientPhone(
      this.config,
      input.phone,
    );
    const [route] = await this.database.query<{ tenant_id: string | null }[]>(
      'SELECT iam.whatsapp_connection_tenant($1) AS tenant_id',
      [input.phoneNumberId],
    );
    const tenantId = route?.tenant_id;
    if (!tenantId || (demoTenant && tenantId !== demoTenant))
      throw new ForbiddenException();
    const encryptedKey =
      this.config.get<string>('WHATSAPP_CREDENTIAL_KEY') ?? '';
    if (!/^[0-9a-f]{64}$/i.test(encryptedKey))
      throw new ServiceUnavailableException();
    const cipher = new WhatsappCredentialCrypto(encryptedKey);
    const body = {
      phone: patientPhone,
      messageId: input.messageId,
      text: input.text,
    };
    const prepared = await this.inTenant(tenantId, async () => {
      const rows = await this.tenancy.manager.query<
        { encrypted_access_token: string }[]
      >(
        `SELECT encrypted_access_token FROM public.whatsapp_tenant_connections
         WHERE tenant_id=$1 AND phone_number_id=$2 AND status='ready'`,
        [tenantId, input.phoneNumberId],
      );
      if (!rows.length) throw new ForbiddenException();
      const flowId = this.config.get<string>('WHATSAPP_FLOW_ID')?.trim() ?? '';
      const asFlow = /^\d{1,30}$/.test(flowId) && opensBookingFlow(input.text);
      if (asFlow) await this.deliveries.prepareFlow(body);
      const response = asFlow
        ? undefined
        : await this.conversation.process(body);
      const claim = await this.deliveries.claim(body);
      if (!claim.send || !claim.attempt) return { send: false as const };
      return {
        send: true as const,
        attempt: claim.attempt,
        token: cipher.decrypt(tenantId, rows[0].encrypted_access_token),
        response,
        flowId: asFlow ? flowId : undefined,
      };
    });
    if (!prepared.send) return { status: 'duplicate' as const };

    let result: 'sent' | 'uncertain';
    if (prepared.flowId) {
      const flow = await this.sendToMeta(
        input.phoneNumberId,
        prepared.token,
        this.flowPayload(
          input.phone.slice(1),
          prepared.flowId,
          signFlowToken(encryptedKey, {
            tenantId,
            phone: input.phone,
            phoneNumberId: input.phoneNumberId,
          }),
        ),
      );
      // Meta answered with a definite refusal (for example 139000 «Blocked by
      // Integrity»): nothing reached the patient, so answer with the usual text
      // menus instead of leaving the message unanswered.
      result =
        flow === 'rejected'
          ? await this.sendTextFallback(tenantId, input, body, prepared.token)
          : flow;
    } else {
      const sent = await this.sendToMeta(
        input.phoneNumberId,
        prepared.token,
        whatsappMetaPayload(
          input.phone.slice(1),
          prepared.response!.reply,
          prepared.response!.menu,
        ),
      );
      result = sent === 'sent' ? 'sent' : 'uncertain';
    }
    await this.inTenant(tenantId, () =>
      this.deliveries.result({
        phone: patientPhone,
        messageId: input.messageId,
        attempt: prepared.attempt,
        result,
      }),
    );
    return { status: result };
  }

  /**
   * Text conversation used when Meta refuses the Flow. It is stored under its
   * own derived message id, so a retry of the original message stays a
   * duplicate and the fallback itself is sent at most once.
   */
  private async sendTextFallback(
    tenantId: string,
    input: { phoneNumberId: string; phone: string; messageId: string },
    body: { phone: string; messageId: string; text: string },
    token: string,
  ): Promise<'sent' | 'uncertain'> {
    // Always CITA: every variant that opens the Flow means «start a booking».
    const fallback = {
      phone: body.phone,
      messageId: `${body.messageId}#texto`,
      text: 'CITA',
    };
    const prepared = await this.inTenant(tenantId, async () => {
      const response = await this.conversation.process(fallback);
      const claim = await this.deliveries.claim(fallback);
      return claim.send && claim.attempt
        ? { attempt: claim.attempt, response }
        : undefined;
    });
    if (!prepared) return 'uncertain';
    const sent = await this.sendToMeta(
      input.phoneNumberId,
      token,
      whatsappMetaPayload(
        input.phone.slice(1),
        prepared.response.reply,
        prepared.response.menu,
      ),
    );
    const result = sent === 'sent' ? 'sent' : 'uncertain';
    await this.inTenant(tenantId, () =>
      this.deliveries.result({
        phone: fallback.phone,
        messageId: fallback.messageId,
        attempt: prepared.attempt,
        result,
      }),
    );
    return result;
  }

  /** «rejected» only when Meta answered 4xx: the message was surely not sent. */
  private async sendToMeta(
    phoneNumberId: string,
    token: string,
    payload: unknown,
  ): Promise<'sent' | 'rejected' | 'uncertain'> {
    try {
      const response = await fetch(
        `https://graph.facebook.com/v25.0/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(20_000),
        },
      );
      if (response.ok) {
        const data: unknown = await response.json();
        const messages = (data as { messages?: unknown })?.messages;
        if (
          Array.isArray(messages) &&
          typeof messages[0]?.id === 'string' &&
          messages[0].id
        )
          return 'sent';
        return 'uncertain';
      }
      return response.status >= 400 && response.status < 500
        ? 'rejected'
        : 'uncertain';
    } catch {
      /* The remote outcome is unknown: never retry automatically. */
      return 'uncertain';
    }
  }
}
