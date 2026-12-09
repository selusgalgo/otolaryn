# WhatsApp en producción (VPS Mederi) con el número de prueba

Estado a 2026-11-23: el flujo de reserva por texto funciona de extremo a extremo
con el número de prueba de Meta (`WHATSAPP_ONBOARDING_DEMO_PHONE_ID`).

## Cadena

Meta (app **Mederi Citas**, publicada) → webhook n8n → workflow
`Mederi · WhatsApp conexión autónoma` (`scripts/n8n/whatsapp-conexion-autonoma.json`)
→ pasarela privada `172.18.0.1:31093` (`mederi-whatsapp-demo-router.service`)
→ backend `POST /integrations/whatsapp-tenant-router/messages`
→ el router resuelve la clínica por `phone_number_id`, ejecuta la conversación y
**responde él mismo** a Meta con el token cifrado de la clínica.

n8n solo recibe, normaliza (filtra por `phone_number_id`) y reenvía.

## Piezas y ajustes hechos

| Pieza | Ajuste |
| --- | --- |
| Meta app | Publicada; icono, categoría y política de privacidad rellenos. Webhook `whatsapp_business_account` → URL del trigger del workflow n8n (campo `messages`). |
| Conexión de la clínica | Fila `ready` en `public.whatsapp_tenant_connections` (token cifrado con `WHATSAPP_CREDENTIAL_KEY`). Se crea con `scripts/register-whatsapp-test-connection.cjs <id credencial n8n>` en el VPS. |
| Pasarela | `WHATSAPP_GATEWAY_ALLOWED_CLIENT` debe ser la IP del contenedor `n8n` (`docker inspect n8n`), no la del task-runner. Tras cambiarla: `systemctl daemon-reload && systemctl restart mederi-whatsapp-demo-router`. |
| Backend `.env` | `WHATSAPP_BOOKING_DEMO_SHARED_PHONE=+34600000992,+34600000993`. Sin esto, los alias de demo chocan con pacientes demo existentes y la confirmación falla ("no he podido confirmar la cita"). |
| Remitentes | `WHATSAPP_ROUTER_DEMO_BINDINGS` (en `/etc/mederi/whatsapp-demo-signup.env`) asigna cada móvil real a un alias. Solo contestan los móviles listados. |
| n8n | Un solo workflow con WhatsApp Trigger activo a la vez: cada activación reescribe el callback de la app en Meta. Credencial de la pasarela: `Mederi DEMO · pasarela interna`. |

## Diagnóstico rápido

- Sin ejecuciones en n8n: comprobar que la app está publicada y que `GET /{app-id}/subscriptions` apunta al webhook del workflow activo.
- `ECONNREFUSED 172.18.0.1:31092`: el workflow apunta a la pasarela local antigua; usar el de `scripts/n8n/whatsapp-conexion-autonoma.json` (puerto 31093).
- `401` desde n8n a la pasarela: credencial `httpHeaderAuth` no coincide con `gateway.sha256`.
- `403`: IP del cliente no permitida, o remitente fuera de `WHATSAPP_ROUTER_DEMO_BINDINGS`.

## Pendiente

- Conectar el número real 614 23 17 15 por coexistencia: depende de la aprobación de Tech Provider (App Review) en Meta y de suscribir `smb_message_echoes`, `smb_app_state_sync` e `history`.
- Condiciones del servicio de la app Meta: apuntan a las de Google; poner las propias.

## WhatsApp Flows en la demo

El backend envía el Flow de reserva (pantallas de profesional, fecha, hora,
datos y resumen) cuando existe `WHATSAPP_FLOW_ID` y el paciente escribe CITA,
«reservar cita», «quiero cita», «pedir cita», «nueva cita» o «reservar», o
pulsa «Reservar cita» en el menú de bienvenida.

Si Meta rechaza el Flow con un 4xx (por ejemplo `139000` «Blocked by
Integrity»), el paciente recibe en su lugar los menús de texto de siempre. Si
Meta no responde o da un 5xx, el envío queda como incierto y no se repite.

Con el número de prueba de Meta, el envío de Flows se rechazó con `139000`
(noviembre de 2026). Lo previsible es que haga falta un número real con
nombre visible aprobado y límite de mensajes ampliado.

Puesta en marcha (en el VPS):

1. La conexión de la clínica demo debe estar `ready` con el número que va a
   enviar (WABA, `phone_number_id` y token cifrado en
   `public.whatsapp_tenant_connections`).
2. `node scripts/setup-whatsapp-flow.cjs docs/mederi-whatsapp-flows-dinamico.json`
   registra la clave pública del número y crea el Flow. Toma el WABA, el
   número y el token de esa conexión. Usa la clínica demo de
   `WHATSAPP_ROUTER_DEMO_TENANT_ID`, o la de `MEDERI_FLOW_TENANT_ID` si se
   define.
3. Poner en el `.env` del backend `WHATSAPP_FLOW_ID=<id>` y
   `WHATSAPP_FLOW_PRIVATE_KEY_FILE=/etc/mederi/whatsapp-flow-private.pem`
   (legible por el usuario del backend). Mientras el Flow esté en borrador,
   poner también `WHATSAPP_FLOW_MODE=draft`. Reiniciar `mederi-backend`.
4. Publicar el Flow en WhatsApp Manager cuando se haya probado desde un móvil
   de la demo, y quitar `WHATSAPP_FLOW_MODE`.
